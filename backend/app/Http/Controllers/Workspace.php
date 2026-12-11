<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Support\PublicCatalog;
use Illuminate\Database\QueryException;
use Illuminate\Http\Client\HttpClientException;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Validation\Rule;

class Workspace extends Records
{
    private const AREAS = [
        'dhaka' => [23.8103, 90.4125, ['ঢাকা', 'Dacca']],
        'narayanganj' => [23.6238, 90.5000, ['নারায়ণগঞ্জ', 'নারায়ণগঞ্জ']],
        'bogura' => [24.8465, 89.3773, ['বগুড়া', 'বগুড়া', 'Bogra']],
        'rajshahi' => [24.3745, 88.6042, ['রাজশাহী']],
        'rangpur' => [25.7439, 89.2752, ['রংপুর']],
        'khulna' => [22.8456, 89.5403, ['খুলনা']],
        'barishal' => [22.7010, 90.3535, ['বরিশাল', 'Barisal']],
        'sylhet' => [24.8949, 91.8687, ['সিলেট']],
        'chattogram' => [22.3569, 91.7832, ['চট্টগ্রাম', 'Chittagong', 'Chattagram']],
        'mymensingh' => [24.7471, 90.4203, ['ময়মনসিংহ', 'ময়মনসিংহ']],
    ];

    public static function districtNames(string $district): array
    {
        $normalized = PublicCatalog::normalized([$district])[0];
        foreach (self::AREAS as $key => [, , $aliases]) {
            if (in_array($normalized, PublicCatalog::normalized([$key, ...$aliases]), true)) {
                return [$key, ...$aliases];
            }
        }

        return [$district];
    }

    public function overview(Request $request)
    {
        $role = $request->user()->role;
        $id = $this->allow($request, ...Accounts::ROLES);
        $queries = match ($role) {
            'farmer' => [
                'advisories' => DB::table('advisories')->where('farmer_id', $id),
                'orders' => DB::table('orders')->where('farmer_id', $id),
                'listings' => DB::table('crop_listings')->where('farmer_id', $id),
                'enquiries' => DB::table('enquiries')->whereIn('listing_id', DB::table('crop_listings')->where('farmer_id', $id)->select('id')),
            ],
            'officer' => ['advisories' => DB::table('advisories')->whereIn('farmer_id', PublicCatalog::visibleOwners('farmer'))
                ->where(fn ($query) => $query->where('officer_id', $id)->orWhere('status', 'open'))],
            'vendor' => [
                'products' => DB::table('products')->where('vendor_id', $id),
                'orders' => DB::table('orders')->where('vendor_id', $id),
            ],
            'company' => ['enquiries' => DB::table('enquiries')->where('company_id', $id)],
            'admin' => [
                'users' => self::adminUsers($request->user()), 'advisories' => DB::table('advisories'),
                'orders' => DB::table('orders'), 'enquiries' => DB::table('enquiries'),
            ],
        };
        $counts = $recent = [];
        foreach ($queries as $module => $query) {
            $counts[$module] = (clone $query)->count();
            if ($module !== 'users') {
                $columns = match ($module) {
                    'advisories' => ['title', 'status', 'crop', 'area'],
                    'orders' => ['product_name', 'status'],
                    'listings' => ['crop', 'status'],
                    'enquiries' => ['status'],
                    'products' => ['name', 'name_bn', 'category', 'price', 'stock', 'unit', 'available', 'is_demo', 'demo_key', 'photo'],
                };
                if ($role === 'vendor' && $module === 'orders') {
                    $query->whereIn('status', ['placed', 'accepted', 'processing']);
                }
                $query->select(['id', 'created_at', ...$columns]);
                if ($role === 'farmer' && $module === 'advisories') {
                    $query->selectRaw('exists (select 1 from advisory_replies where advisory_replies.advisory_id = advisories.id) as has_reply');
                }
                $recent[$module] = $query->latest('created_at')->latest('id')->limit(3)->get();
            }
        }

        $unread = DB::table('notices')->where('user_id', $id)->whereNull('read_at')->count();
        $sales = null;
        if ($role === 'vendor') {
            $start = now('Asia/Dhaka')->startOfMonth();
            $end = $start->copy()->addMonth();
            $delivered = DB::table('orders')->where('vendor_id', $id)->where('status', 'delivered')
                ->where('created_at', '>=', $start->copy()->utc())->where('created_at', '<', $end->utc())
                ->selectRaw('count(*) AS order_count, coalesce(sum(price * quantity), 0)::text AS total')->first();
            $sales = ['month' => $start->format('Y-m'), 'order_count' => $delivered->order_count, 'total' => $delivered->total];
        }

        $attention = match ($role) {
            'officer' => ['open' => DB::table('advisories')->where('status', 'open')->whereIn('farmer_id', PublicCatalog::visibleOwners('farmer'))->count(),
                'assigned' => DB::table('advisories')->where('officer_id', $id)->where('status', 'assigned')->count(),
                'resolved' => DB::table('advisories')->where('officer_id', $id)->where('status', 'resolved')->count()],
            'vendor' => [
                'low' => DB::table('products')->where('vendor_id', $id)->where('stock', '<=', 5)->where('available', true)->count(),
                'published' => DB::table('products')->where('vendor_id', $id)->where('available', true)->count(),
                'incoming' => DB::table('orders')->where('vendor_id', $id)->where('status', 'placed')->count(),
            ],
            'admin' => self::adminUsers($request->user())->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status')->all(),
            default => [],
        };

        return compact('counts', 'recent', 'unread', 'sales', 'attention');
    }

    public function report(Request $request)
    {
        $this->allow($request, 'admin');
        $input = $request->validate(['from' => 'required|date_format:Y-m-d', 'to' => 'required|date_format:Y-m-d|after_or_equal:from', 'demo' => 'required|boolean']);
        $from = Carbon::parse($input['from'], 'Asia/Dhaka')->startOfDay();
        $end = Carbon::parse($input['to'], 'Asia/Dhaka')->addDay()->startOfDay();
        abort_if($from->diffInDays($end) > 366, 422);
        $demo = $request->boolean('demo');
        $bounds = [$from->copy()->utc(), $end->copy()->utc()];
        $daily = function ($query, string $table) use ($bounds) {
            return $query->where($table.'.created_at', '>=', $bounds[0])->where($table.'.created_at', '<', $bounds[1])
                ->selectRaw("date(($table.created_at at time zone 'UTC') at time zone 'Asia/Dhaka') as day, count(*)::int as total")
                ->groupByRaw('1')->pluck('total', 'day');
        };
        $advisory = $daily(DB::table('advisories')->where('is_demo', $demo), 'advisories');
        $listings = $daily(DB::table('crop_listings')->where('is_demo', $demo), 'crop_listings');
        $orders = self::reportOrders($demo);
        $statuses = (clone $orders)->where('orders.created_at', '>=', $bounds[0])->where('orders.created_at', '<', $bounds[1])
            ->selectRaw('orders.status, count(*)::int as total, sum(orders.quantity * orders.price)::text as value')
            ->groupBy('orders.status')->orderBy('orders.status')->get();
        $orders = $daily($orders, 'orders');
        $rows = [];
        for ($day = $from->copy(); $day < $end; $day->addDay()) {
            $date = $day->toDateString();
            $rows[] = ['date' => $date, 'advisories' => $advisory[$date] ?? 0, 'listings' => $listings[$date] ?? 0, 'orders' => $orders[$date] ?? 0];
        }

        return ['rows' => $rows, 'statuses' => $statuses];
    }

    public static function reportOrders(bool $demo)
    {
        $orders = DB::table('orders')->join('users as farmers', 'orders.farmer_id', '=', 'farmers.id')
            ->join('products', 'orders.product_id', '=', 'products.id');

        return $demo
            ? $orders->where(fn ($query) => $query->where('farmers.is_demo', true)->orWhere('products.is_demo', true))
            : $orders->where('farmers.is_demo', false)->where('products.is_demo', false);
    }

    public function system(Request $request)
    {
        $this->allow($request, 'admin');
        $postgres = null;
        $weather = null;
        try {
            $postgres = DB::connection()->getDriverName() === 'pgsql' && (int) DB::scalar('select 1') === 1;
        } catch (\Throwable $failure) {
            report($failure);
        }
        try {
            $weather = Cache::store('weather')->get('last-success-at');
        } catch (\Throwable $failure) {
            report($failure);
        }

        return ['api_at' => now()->toIso8601String(), 'postgres' => $postgres, 'weather_at' => $weather];
    }

    public function users(Request $request)
    {
        $this->allow($request, 'admin');
        $query = self::adminUsers($request->user())->latest('id');
        $filters = $request->validate(['q' => 'nullable|string|max:100', 'status' => 'nullable|in:active,pending,rejected,suspended']);
        if (! empty($filters['q'])) {
            $search = '%'.$filters['q'].'%';
            $query->where(fn ($scope) => $scope->where('name', 'ilike', $search)->orWhere('email', 'ilike', $search));
        }
        if (! empty($filters['status'])) {
            $query->where('status', $filters['status']);
        }
        if ($role = $request->query('role')) {
            abort_unless(is_string($role) && in_array($role, Accounts::ROLES, true), 422);
            $query->where('role', $role);
        }

        return $query->paginate(25, [...Accounts::FIELDS, 'approval_demo_owner_id']);
    }

    public static function adminUsers(User $admin)
    {
        return User::query()->whereNull('demo_owner_id')->where('role', '<>', 'demo_host')
            ->where(fn ($query) => $query->whereNull('approval_demo_owner_id')->orWhere('approval_demo_owner_id', $admin->id));
    }

    public function showAdminUser(Request $request, int $user)
    {
        $this->allow($request, 'admin');

        return self::adminUsers($request->user())->findOrFail($user, [...Accounts::FIELDS, 'approval_demo_owner_id']);
    }

    public function userStatus(Request $request, int $user)
    {
        $admin = $this->allow($request, 'admin');
        $status = $request->validate(['status' => 'required|in:active,rejected,suspended'])['status'];

        return DB::transaction(function () use ($admin, $user, $status) {
            $record = User::query()->lockForUpdate()->findOrFail($user);
            abort_if($record->is_owner || $record->demo_owner_id !== null, 403);
            abort_if($record->approval_demo_owner_id !== null && (int) $record->approval_demo_owner_id !== $admin, 404);
            abort_if($record->role === 'admin', 403);
            $next = ['pending' => ['active', 'rejected'], 'active' => ['suspended'], 'suspended' => ['active'], 'rejected' => ['active']];
            abort_unless(in_array($status, $next[$record->status] ?? [], true), 409);
            $record->forceFill(['status' => $status])->save();
            if ($status === 'suspended') {
                DB::table('sessions')->where('user_id', $user)->delete();
            }
            $this->activity($admin, 'account.'.$status, $user);

            return $record->only(Accounts::FIELDS);
        });
    }

    public function notices(Request $request)
    {
        $query = DB::table('notices')->where('user_id', $this->allow($request, ...Accounts::ROLES));
        $unread = (clone $query)->whereNull('read_at')->count();
        if ($request->query('status') === 'unread') {
            $query->whereNull('read_at');
        }

        return $query->latest('id')->paginate(25)->toArray() + ['unread' => $unread];
    }

    public function read(Request $request, int $notice)
    {
        $id = $this->allow($request, ...Accounts::ROLES);
        $row = $this->row('notices', $notice);
        abort_unless($row->user_id === $id, 403);
        DB::table('notices')->where('id', $notice)->whereNull('read_at')->update(['read_at' => now()]);

        return response()->json($this->row('notices', $notice));
    }

    public function history(Request $request)
    {
        $this->allow($request, 'admin');

        return DB::table('activity')->join('users', 'users.id', '=', 'activity.user_id')
            ->select('activity.*', 'users.name as actor_name')->latest('activity.id')->paginate(25);
    }

    public function prices(Request $request)
    {
        $filters = $request->validate([
            'area' => ['nullable', Rule::in(array_keys(self::AREAS))],
            'limit' => 'sometimes|integer|min:1|max:25',
            'crop' => 'nullable|string|max:100',
            'unit' => ['nullable', Rule::in(array_keys(PublicCatalog::UNITS))],
            'distinct' => 'sometimes|boolean',
        ]);
        $columns = ['id', 'area', 'product', 'market', 'unit', 'source', 'price', 'observed_on', 'is_demo'];
        [$cropGroup, $bindings] = PublicCatalog::cropGroup('product');
        $query = DB::table('market_prices')->where('review_status', 'published')->select($columns)->selectRaw($cropGroup.' AS crop_key', $bindings);
        if ($area = $filters['area'] ?? null) {
            $query->where(function ($scope) use ($area): void {
                $scope->where('area', $area)->orWhere(function ($legacy) use ($area): void {
                    $legacy->whereNull('area')->where(function ($market) use ($area): void {
                        foreach ([$area, ...self::AREAS[$area][2]] as $name) {
                            $market->orWhere('market', 'ilike', '%'.$name.'%');
                        }
                    });
                });
            });
        }
        if ($crop = $filters['crop'] ?? null) {
            $query->whereRaw('('.$cropGroup.') = ?', [...$bindings, mb_strtolower(trim($crop))]);
        }
        if ($unit = $filters['unit'] ?? null) {
            $query->whereIn(DB::raw('lower(trim(unit))'), PublicCatalog::normalized(PublicCatalog::UNITS[$unit]));
        }
        if ($request->boolean('distinct')) {
            $query->selectRaw('row_number() OVER (PARTITION BY '.$cropGroup.' ORDER BY is_demo, observed_on DESC, id DESC) AS crop_rank', $bindings);
            $query = DB::query()->fromSub($query, 'ranked')->where('crop_rank', 1)->select([...$columns, 'crop_key']);
        }

        try {
            return $query->orderBy('is_demo')->orderByDesc('observed_on')->orderByDesc('id')
                ->paginate((int) ($filters['limit'] ?? 25))->withQueryString();
        } catch (QueryException $failure) {
            report($failure);
            $state = (string) $failure->getCode();
            $reason = match (true) {
                in_array($state, ['42P01', '42703'], true) => 'market_price_schema_missing',
                str_starts_with($state, '28') => 'database_authentication_failed',
                str_starts_with($state, '08'), $state === '3D000' => 'database_connection_failed',
                default => 'market_price_query_failed',
            };

            return response()->json(['message' => __('Service unavailable'), 'reason' => $reason], 503);
        }
    }

    public static function adminPriceQuery(User $admin)
    {
        return DB::table('market_prices')->where(fn ($query) => $query->whereNull('review_demo_owner_id')
            ->orWhere('review_demo_owner_id', $admin->id));
    }

    public function adminPrices(Request $request, ?int $price = null)
    {
        $this->allow($request, 'admin');
        $base = self::adminPriceQuery($request->user());
        if ($price !== null) {
            return response()->json($base->find($price) ?? abort(404));
        }
        $filters = $request->validate(['status' => 'nullable|in:pending,published,rejected']);
        $counts = (clone $base)->selectRaw('review_status, count(*) as total')->groupBy('review_status')->pluck('total', 'review_status');
        if ($status = $filters['status'] ?? null) {
            $base->where('review_status', $status);
        }

        return $base->orderByRaw("case when review_status = 'pending' then 0 else 1 end")
            ->latest('observed_on')->latest('id')->paginate(25)->toArray() + ['counts' => $counts];
    }

    public function reviewPrice(Request $request, int $price)
    {
        $admin = $this->allow($request, 'admin');
        $status = $request->validate(['status' => 'required|in:published,rejected'])['status'];

        return DB::transaction(function () use ($request, $price, $status, $admin) {
            $record = self::adminPriceQuery($request->user())->lockForUpdate()->find($price) ?? abort(404);
            abort_unless($record->review_status === 'pending', 409);
            $this->activity($admin, 'market_price.'.$status, $price);

            return response()->json($this->update('market_prices', $price, ['review_status' => $status]));
        });
    }

    public function price(Request $request, ?int $price = null)
    {
        $id = $this->allow($request, 'admin');
        $data = $request->validate([
            'product' => 'required|string|max:100', 'market' => 'required|string|max:120',
            'unit' => 'required|string|max:30', 'source' => 'required|string|max:255',
            'observed_on' => 'required|date_format:Y-m-d',
            'price' => 'required|numeric|decimal:0,2|min:0.01|max:9999999999.99',
            'is_demo' => 'required|boolean',
            'area' => ['nullable', Rule::in(array_keys(self::AREAS))],
        ]);

        return DB::transaction(function () use ($price, $data, $id, $request) {
            if ($price !== null) {
                $before = self::adminPriceQuery($request->user())->lockForUpdate()->find($price) ?? abort(404);
                if ($before->review_demo_owner_id !== null) {
                    $data['is_demo'] = true;
                }
            }
            $record = $price === null ? $this->create('market_prices', $data) : $this->update('market_prices', $price, $data);
            $this->activity($id, 'market_price.saved', $record->id);

            return response()->json($record, $price === null ? 201 : 200);
        });
    }

    public function weather(Request $request)
    {
        $area = $request->validate(['area' => ['required', Rule::in(array_keys(self::AREAS))]])['area'];
        [$lat, $lng] = self::AREAS[$area];
        $cache = Cache::store('weather');
        $cacheKey = 'current:v1:'.$area;
        $cached = $cache->get($cacheKey);
        if ($cached && now()->timestamp - strtotime($cached['retrieved_at']) < 300) {
            return $cached;
        }

        try {
            $client = Http::connectTimeout(4)->timeout(8);
            if (PHP_OS_FAMILY === 'Windows' && defined('CURLSSLOPT_NATIVE_CA')) {
                $client->withOptions(['curl' => [CURLOPT_SSL_OPTIONS => CURLSSLOPT_NATIVE_CA]]);
            }
            $forecast = $client->get('https://api.open-meteo.com/v1/forecast', [
                'latitude' => $lat, 'longitude' => $lng, 'current' => 'temperature_2m,weather_code,relative_humidity_2m,precipitation,wind_speed_10m',
                'timezone' => 'Asia/Dhaka',
            ])->throw()->json();
        } catch (HttpClientException $failure) {
            report($failure);
            $forecast = null;
        }
        if (! is_numeric($forecast['current']['temperature_2m'] ?? null)
            || ! is_numeric($forecast['current']['weather_code'] ?? null)
            || ! is_array($forecast['current_units'] ?? null)) {
            abort_unless($cached, 503);

            return array_replace($cached, ['stale' => true]);
        }

        $result = [
            'area' => $area, 'source' => 'Open-Meteo', 'timezone' => 'Asia/Dhaka',
            'retrieved_at' => now('Asia/Dhaka')->toIso8601String(), 'stale' => false,
            'current' => $forecast['current'], 'units' => $forecast['current_units'],
        ];
        $cache->put($cacheKey, $result, now()->addDay());
        $cache->forever('last-success-at', $result['retrieved_at']);

        return $result;
    }
}
