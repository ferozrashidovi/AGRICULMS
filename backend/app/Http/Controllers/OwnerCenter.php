<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Support\PublicCatalog;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class OwnerCenter extends Records
{
    private const TABLES = [
        'users' => ['id', 'name', 'role', 'status'],
        'advisories' => ['id', 'title', 'crop', 'area', 'status'],
        'crop_listings' => ['id', 'crop', 'district', 'quantity', 'status'],
        'buying_requirements' => ['id', 'crop', 'district', 'quantity', 'needed_on'],
        'products' => ['id', 'name', 'category', 'stock', 'available'],
        'orders' => ['id', 'product_name', 'quantity', 'status'],
        'enquiries' => ['id', 'listing_id', 'quantity', 'status'],
        'market_prices' => ['id', 'product', 'market', 'price', 'observed_on', 'review_status'],
    ];

    private function summaryQuery(string $table, User $owner, bool $demo)
    {
        $query = DB::table($table);

        return match ($table) {
            'users' => Workspace::adminUsers($owner)->where('is_demo', $demo),
            'advisories' => $query->whereIn('status', ['open', 'assigned'])->where('is_demo', $demo),
            'crop_listings' => $query->where('status', 'open')->where('is_demo', $demo)
                ->where(function ($scope) use ($owner, $demo) {
                    $scope->whereIn('farmer_id', PublicCatalog::visibleOwners('farmer'));
                    if ($demo) {
                        $scope->orWhereIn('farmer_id', DB::table('users')->where('demo_owner_id', $owner->id)->select('id'));
                    }
                }),
            'buying_requirements' => $query->whereIn('company_id', DB::table('users')->where('is_demo', $demo)->select('id')),
            'products' => $query->where('available', true)->where('is_demo', $demo),
            'orders' => Workspace::reportOrders($demo),
            'enquiries' => $query->whereIn('listing_id', DB::table('crop_listings')->where('is_demo', $demo)->select('id')),
            'market_prices' => Workspace::adminPriceQuery($owner)->where('is_demo', $demo),
        };
    }

    public function index(Request $request)
    {
        $owner = $this->owner($request);
        abort_if($request->attributes->has('workspace_owner'), 403);
        $resource = $request->validate([
            'resource' => 'nullable|in:'.implode(',', array_keys(self::TABLES)),
            'status' => 'nullable|in:pending,active,suspended,rejected',
            'demo' => 'sometimes|boolean',
        ]);
        $demo = $request->boolean('demo');
        $counts = [];
        foreach (array_keys(self::TABLES) as $table) {
            $counts[$table] = $this->summaryQuery($table, $owner, $demo)->count();
        }
        $table = $resource['resource'] ?? 'users';
        $query = $this->summaryQuery($table, $owner, $demo);
        if ($table === 'users' && ! empty($resource['status'])) {
            $query->where('status', $resource['status']);
        }

        return [
            'counts' => $counts,
            'pending' => Workspace::adminUsers($owner)->where('is_demo', $demo)->where('status', 'pending')->count(),
            'records' => $query->select(array_map(fn ($field) => $table.'.'.$field, self::TABLES[$table]))->latest($table.'.id')->paginate(15),
            'activity' => DB::table('activity')->where('owner_id', $owner->id)->latest('id')->limit(15)->get(),
        ];
    }

    public function switch(Request $request)
    {
        $owner = $this->owner($request);
        abort_unless($request->hasSession(), 403);
        $input = $request->validate(['role' => 'required|in:admin,farmer,officer,vendor,company', 'listing_id' => 'sometimes|integer|min:1',
            'approved_demo_id' => 'sometimes|integer|min:1']);
        $role = $input['role'];
        $demoListing = null;
        if ($role === 'admin') {
            $request->session()->forget('demo_profile_id');
        } else {
            [$profile, $demoListing] = DB::transaction(function () use ($owner, $role, $input) {
                User::query()->lockForUpdate()->findOrFail($owner->id);
                if (isset($input['approved_demo_id'])) {
                    return [User::query()->where('approval_demo_owner_id', $owner->id)->where('is_demo', true)
                        ->where('role', $role)->where('status', 'active')->findOrFail($input['approved_demo_id']), null];
                }
                $listing = $role === 'company' && isset($input['listing_id'])
                    ? $this->scenarioListing($owner, $input['listing_id']) : null;
                if (in_array($role, ['farmer', 'vendor'], true)) {
                    $this->seedProductEnquiries($owner);
                }

                return [$this->profile($owner, $role), $listing];
            });
            $request->session()->put('demo_profile_id', $profile->id);
        }
        $request->session()->regenerate(true);
        DB::table('activity')->insert([
            'user_id' => $owner->id, 'action' => 'demo.switch', 'record_id' => $owner->id,
            'owner_id' => $owner->id, 'demo_role' => $role, 'created_at' => now(),
        ]);

        return $demoListing ? response()->json(['listing_id' => $demoListing]) : response()->noContent();
    }

    public function prepareDemo(Request $request)
    {
        $owner = $this->owner($request);
        abort_if($request->attributes->has('workspace_owner'), 403);
        $this->seedAdminDemo($owner);

        return response()->noContent();
    }

    public function seedAdminDemo(User $owner): void
    {
        DB::transaction(function () use ($owner) {
            User::query()->lockForUpdate()->findOrFail($owner->id);
            foreach ([
                ['farmer', 'ডেমো কৃষক রহিম'], ['vendor', 'ডেমো সবুজ কৃষি সরবরাহ'],
                ['officer', 'ডেমো কর্মকর্তা নীলা'], ['farmer', 'ডেমো কৃষক সালমা'],
                ['vendor', 'ডেমো গ্রামীণ কৃষি যন্ত্র'], ['company', 'ডেমো ফসল ক্রেতা'],
            ] as $index => [$role, $name]) {
                $email = "approval-{$owner->id}-{$index}@demo.agriculms.invalid";
                if (User::query()->where('email', $email)->exists()) {
                    continue;
                }
                $user = new User;
                $user->forceFill(['email' => $email, 'name' => $name, 'role' => $role, 'is_demo' => true,
                    'status' => 'pending', 'locale' => 'bn', 'password' => Str::random(64),
                    'approval_demo_owner_id' => $owner->id])->save();
                $this->notice($owner->id, 'account-review', $user->id);
            }
            foreach ([
                ['Potato', 'bogura', 'Mahasthan, Bogura', 32],
                ['Garlic', 'narayanganj', 'Nitaiganj, Narayanganj', 154],
                ['Onion', 'rajshahi', 'Shaheb Bazar, Rajshahi', 63],
                ['Potato', 'rangpur', 'City Bazar, Rangpur', 29],
            ] as $index => [$product, $area, $market, $price]) {
                $key = "admin-review-{$owner->id}-{$index}";
                if (DB::table('market_prices')->where('demo_key', $key)->exists()) {
                    continue;
                }
                $record = $this->create('market_prices', compact('product', 'area', 'market', 'price') + [
                    'unit' => 'kg', 'source' => 'AGRICULMS demo submission', 'observed_on' => now('Asia/Dhaka')->toDateString(),
                    'is_demo' => true, 'demo_key' => $key, 'review_status' => 'pending', 'review_demo_owner_id' => $owner->id,
                ]);
                $this->notice($owner->id, 'price-review', $record->id);
            }
            $farmer = $this->profile($owner, 'farmer');
            $vendor = $this->profile($owner, 'vendor');
            $this->seedProductEnquiries($owner);
            $product = DB::table('products')->where('vendor_id', $vendor->id)->where('is_demo', true)->where('name', 'Irrigation pump')->first();
            foreach (['placed', 'accepted', 'processing', 'delivered', 'delivered', 'cancelled'] as $index => $status) {
                $submission = vsprintf('%s%s-%s-%s-%s-%s%s%s', str_split(substr(hash('sha256', "admin-demo-{$owner->id}-{$index}"), 0, 32), 4));
                if (! DB::table('orders')->where('farmer_id', $farmer->id)->where('submission', $submission)->exists()) {
                    $this->create('orders', ['farmer_id' => $farmer->id, 'vendor_id' => $vendor->id, 'product_id' => $product->id,
                        'product_name' => $product->name, 'quantity' => 1, 'price' => $product->price, 'unit' => $product->unit,
                        'submission' => $submission, 'status' => $status]);
                }
            }
            foreach ([
                ['আমন ধান', 'নারায়ণগঞ্জ', 'আমন ধানের পাতা হলুদ হচ্ছে'],
                ['আলু', 'বগুড়া', 'আলু গাছের পাতায় বাদামি দাগ'],
                ['পেঁয়াজ', 'রাজশাহী', 'পেঁয়াজের পাতার আগা শুকিয়ে যাচ্ছে'],
            ] as [$crop, $area, $title]) {
                if (! DB::table('advisories')->where('farmer_id', $farmer->id)->where('title', $title)->exists()) {
                    $this->create('advisories', compact('crop', 'area', 'title') + ['farmer_id' => $farmer->id,
                        'description' => 'ডেমো পরামর্শের আবেদন।', 'is_demo' => true]);
                }
            }
            foreach ([
                ['potato', 'Potato', 'Bogura', 'Shibganj', 220, 30],
                ['garlic', 'Garlic', 'Narayanganj', 'Sonargaon', 90, 146],
                ['onion', 'Onion', 'Rajshahi', 'Paba', 175, 61],
            ] as $index => [$cropKey, $crop, $district, $upazila, $quantity, $price]) {
                $key = "admin-crop-{$owner->id}-{$index}";
                if (! DB::table('crop_listings')->where('demo_key', $key)->exists()) {
                    $this->create('crop_listings', compact('crop', 'district', 'upazila', 'quantity', 'price') + [
                        'crop_key' => $cropKey, 'farmer_id' => $farmer->id, 'is_demo' => true, 'demo_key' => $key,
                        'unit' => 'kg', 'available_on' => now('Asia/Dhaka')->toDateString(),
                    ]);
                }
            }
        });
    }

    protected function seedProductEnquiries(User $host): void
    {
        $farmer = $this->profile($host, 'farmer');
        if (DB::table('product_enquiries')->where('farmer_id', $farmer->id)->whereNotNull('demo_key')->exists()) {
            return;
        }
        $vendor = $this->profile($host, 'vendor');
        $samples = [
            ['pump', 'Irrigation pump', 'সেচ পাম্প', 'machinery', 'unit', 18000, 3, 1, 'সেচ পাম্পটি এই সপ্তাহে নেওয়া যাবে কি?'],
            ['compost', 'Bagged compost', 'ব্যাগজাত কম্পোস্ট', 'fertilizer', 'kg', 25, 80, 20, '২০ কেজি কম্পোস্টের সরবরাহ খরচ জানাবেন।'],
            ['seeds', 'Vegetable seed packet', 'সবজির বীজের প্যাকেট', 'seeds', 'piece', 60, 30, 5, '৫ প্যাকেট বীজ নিতে চাই। সংগ্রহের সময় জানাবেন।'],
            ['spade', 'Garden spade', 'কোদাল', 'tools', 'piece', 450, 12, 2, '২টি কোদাল পাওয়া যাবে কি?'],
        ];
        foreach ($samples as [$key, $name, $bangla, $category, $unit, $price, $stock, $quantity, $message]) {
            $product = DB::table('products')->where('vendor_id', $vendor->id)->where('is_demo', true)->where('name', $name)->first()
                ?? $this->create('products', [
                    'vendor_id' => $vendor->id, 'name' => $name, 'name_bn' => $bangla,
                    'description' => 'Demo farm supply', 'category' => $category, 'unit' => $unit,
                    'price' => $price, 'stock' => $stock, 'area' => 'narayanganj', 'is_demo' => true,
                ]);
            $this->create('product_enquiries', [
                'farmer_id' => $farmer->id, 'product_id' => $product->id, 'display_name' => $farmer->name,
                'quantity' => $quantity, 'message' => $message, 'is_demo' => true, 'demo_key' => $key,
            ]);
        }
    }

    protected function profile(User $owner, string $role): User
    {
        $account = User::query()->where('demo_owner_id', $owner->id)->where('role', $role)->first();
        if (! $account) {
            $account = new User;
            $account->forceFill([
                'demo_owner_id' => $owner->id, 'role' => $role, 'name' => 'Demo '.ucfirst($role),
                'email' => Str::uuid().'@demo.agriculms.invalid', 'password' => Str::random(64),
                'status' => 'active', 'is_demo' => true, 'locale' => $owner->locale,
            ])->save();
        }
        abort_unless($account->status === 'active' && $account->is_demo, 403);

        return $account;
    }

    private function scenarioListing(User $owner, int $id): int
    {
        $source = DB::table('crop_listings')->where('status', 'open')->find($id) ?? abort(404);
        $farmer = DB::table('users')->where('role', 'farmer')->where('status', 'active')->find($source->farmer_id) ?? abort(404);
        if ($farmer->demo_owner_id === $owner->id) {
            return $id;
        }
        abort_unless($farmer->demo_owner_id === null && (! $source->is_demo || $source->demo_key !== null), 404);
        $key = 'owner-'.$owner->id.'-scenario-'.$id;
        $existing = DB::table('crop_listings')->where('demo_key', $key)->where('status', 'open')->value('id');
        if ($existing) {
            return $existing;
        }
        $copy = Arr::only((array) $source, ['crop', 'crop_key', 'district', 'upazila', 'quantity', 'unit', 'price', 'available_on', 'variety']);
        $demo = $this->create('crop_listings', $copy + [
            'demo_key' => DB::table('crop_listings')->where('demo_key', $key)->exists() ? null : $key,
            'farmer_id' => $this->profile($owner, 'farmer')->id, 'status' => 'open', 'is_demo' => true,
        ]);

        return $demo->id;
    }

    private function owner(Request $request): User
    {
        $owner = Auth::guard('web')->user();
        abort_unless($owner?->is_owner && $owner->role === 'admin' && $owner->status === 'active', 403);

        return $owner;
    }
}
