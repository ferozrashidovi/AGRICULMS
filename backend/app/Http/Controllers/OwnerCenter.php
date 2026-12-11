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
        'market_prices' => ['id', 'product', 'market', 'price', 'observed_on'],
    ];

    private function summaryQuery(string $table)
    {
        $query = DB::table($table);

        return match ($table) {
            'users' => $query->whereNull('demo_owner_id')->where('role', '<>', 'demo_host'),
            'advisories' => $query->whereIn('status', ['open', 'assigned'])->where('is_demo', false),
            'crop_listings' => $query->where('status', 'open')->where('is_demo', false),
            'buying_requirements' => $query->whereIn('company_id', PublicCatalog::visibleOwners('company')),
            'products' => $query->where('available', true)->where('is_demo', false),
            default => $query,
        };
    }

    public function index(Request $request)
    {
        $this->owner($request);
        abort_if($request->attributes->has('workspace_owner'), 403);
        $resource = $request->validate([
            'resource' => 'nullable|in:'.implode(',', array_keys(self::TABLES)),
            'status' => 'nullable|in:pending,active,suspended,rejected',
        ]);
        $counts = [];
        foreach (array_keys(self::TABLES) as $table) {
            $counts[$table] = $this->summaryQuery($table)->count();
        }
        $table = $resource['resource'] ?? 'users';
        $query = $this->summaryQuery($table);
        if ($table === 'users' && ! empty($resource['status'])) {
            $query->where('status', $resource['status']);
        }

        return [
            'counts' => $counts,
            'pending' => DB::table('users')->where('status', 'pending')->count(),
            'records' => $query->select(self::TABLES[$table])->latest('id')->paginate(15),
            'activity' => DB::table('activity')->whereNotNull('owner_id')->latest('id')->limit(15)->get(),
        ];
    }

    public function switch(Request $request)
    {
        $owner = $this->owner($request);
        abort_unless($request->hasSession(), 403);
        $input = $request->validate(['role' => 'required|in:admin,farmer,officer,vendor,company', 'listing_id' => 'sometimes|integer|min:1']);
        $role = $input['role'];
        $demoListing = null;
        if ($role === 'admin') {
            $request->session()->forget('demo_profile_id');
        } else {
            [$profile, $demoListing] = DB::transaction(function () use ($owner, $role, $input) {
                User::query()->lockForUpdate()->findOrFail($owner->id);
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
