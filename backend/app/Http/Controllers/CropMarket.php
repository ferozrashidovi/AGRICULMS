<?php

namespace App\Http\Controllers;

use App\Support\PublicCatalog;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class CropMarket extends Records
{
    private function publishableListings(): Builder
    {
        return DB::table('crop_listings')->where('status', 'open')
            ->where(fn (Builder $period) => $period->whereNull('expires_on')->orWhere('expires_on', '>=', now('Asia/Dhaka')->toDateString()))
            ->whereIn('farmer_id', PublicCatalog::visibleOwners('farmer'));
    }

    private function publicCropQuery(): Builder
    {
        return PublicCatalog::publicSamples($this->publishableListings())
            ->select(['id', 'crop', 'crop_key', 'district', 'upazila', 'quantity', 'unit', 'price', 'available_on', 'is_demo', 'display_name']);
    }

    private function askingPriceListings(string $district): Builder
    {
        return PublicCatalog::publicSamples($this->publishableListings())
            ->whereIn(DB::raw('lower(trim(district))'), PublicCatalog::normalized(Workspace::districtNames($district)))
            ->whereDate('available_on', '<=', now('Asia/Dhaka')->toDateString())
            ->where('quantity', '>', 0)->where('price', '>', 0);
    }

    private function normalizedGroup(string $column, array $aliases): string
    {
        $pdo = DB::connection()->getPdo();
        $expression = "case lower(trim($column)) ";
        foreach ($aliases as $key => $names) {
            foreach (PublicCatalog::normalized($names) as $name) {
                $expression .= 'when '.$pdo->quote($name).' then '.$pdo->quote($key).' ';
            }
        }

        return $expression."else lower(trim($column)) end";
    }

    public function askingPrices(Request $request)
    {
        $filters = $request->validate([
            'district' => 'required|string|max:80', 'crop' => 'nullable|string|max:100',
        ]);
        $query = $this->askingPriceListings($filters['district']);
        if ($crop = $filters['crop'] ?? null) {
            $query->where(fn (Builder $scope) => $scope->where('crop_key', $crop)
                ->orWhereIn(DB::raw('lower(trim(crop))'), PublicCatalog::normalized([$crop, ...(PublicCatalog::CROPS[$crop] ?? [])])));
        }

        $cropGroup = $this->normalizedGroup('crop', PublicCatalog::CROPS);
        $unitGroup = $this->normalizedGroup('unit', array_intersect_key(PublicCatalog::UNITS, ['kg' => true, 'tonne' => true]));

        return $query->selectRaw("coalesce(crop_key, $cropGroup) as crop_group, min(crop) as crop,
                coalesce(lower(trim(variety)), '') as variety, $unitGroup as unit, is_demo,
                count(*)::integer as listing_count, round(avg(price), 2) as mean, min(price) as low, max(price) as high")
            ->groupByRaw('1, 3, 4, 5')->orderBy('is_demo')->orderBy('crop_group')->orderBy('variety')->orderBy('unit')->paginate(12);
    }

    public function askingPriceGroup(Request $request)
    {
        $group = $request->validate([
            'district' => 'required|string|max:80', 'crop_group' => 'required|string|max:100',
            'variety' => 'nullable|string|max:100', 'unit' => 'required|string|max:30', 'demo' => 'required|boolean',
        ]);

        $cropGroup = $this->normalizedGroup('crop', PublicCatalog::CROPS);
        $unitGroup = $this->normalizedGroup('unit', array_intersect_key(PublicCatalog::UNITS, ['kg' => true, 'tonne' => true]));

        return $this->askingPriceListings($group['district'])
            ->whereRaw("coalesce(crop_key, $cropGroup) = ?", [$group['crop_group']])
            ->whereRaw("coalesce(lower(trim(variety)), '') = ?", [$group['variety'] ?? ''])
            ->whereRaw("($unitGroup) = ?", [$group['unit']])
            ->where('is_demo', $request->boolean('demo'))
            ->select(['id', 'crop', 'crop_key', 'district', 'upazila', 'quantity', 'unit', 'price', 'available_on', 'is_demo'])
            ->latest('id')->paginate(12);
    }

    public function publicListings(Request $request)
    {
        $filters = $request->validate([
            'crop' => 'nullable|string|max:100', 'district' => 'nullable|string|max:80',
            'limit' => 'sometimes|integer|min:1|max:12', 'sort' => 'sometimes|in:recent',
        ]);
        $query = $this->publicCropQuery();
        if ($crop = $filters['crop'] ?? null) {
            $names = PublicCatalog::CROPS[$crop] ?? [];
            $query->where(fn (Builder $scope) => $scope->where('crop_key', $crop)
                ->orWhereIn(DB::raw('lower(trim(crop))'), PublicCatalog::normalized([$crop, ...$names])));
        }
        if ($district = $filters['district'] ?? null) {
            $query->where(function (Builder $scope) use ($district): void {
                foreach (Workspace::districtNames($district) as $name) {
                    $scope->orWhere('district', 'ilike', '%'.$name.'%');
                }
            });
        }
        if (! isset($filters['sort'])) {
            $query->orderBy('is_demo');
        }

        return $query->latest('id')->paginate($filters['limit'] ?? 12)->withQueryString();
    }

    public function publicListing(int $listing)
    {
        $crop = $this->publicCropQuery()->addSelect(['variety', 'description', 'photo'])
            ->selectRaw('(price * quantity)::text AS total')->find($listing);
        abort_unless($crop, 404);

        return response()->json($crop);
    }

    public function showListing(Request $request, int $listing)
    {
        $id = $this->allow($request, 'farmer', 'company');
        $query = $request->user()->role === 'farmer'
            ? DB::table('crop_listings')->where('farmer_id', $id)
            : $this->publishableListings()->select(['id', 'crop', 'crop_key', 'district', 'upazila', 'quantity', 'unit', 'price',
                'available_on', 'is_demo', 'status', 'variety', 'description']);
        if ($request->user()->role === 'farmer') {
            $query->select('crop_listings.*');
        }
        $crop = $query->selectRaw('(price * quantity)::text AS total')->find($listing);

        return response()->json($crop ?? abort(404));
    }

    public function listings(Request $request)
    {
        $id = $this->allow($request, 'farmer', 'company');
        $query = $request->user()->role === 'farmer'
            ? DB::table('crop_listings')->where('farmer_id', $id)
            : $this->publishableListings();
        $query->select(['id', 'crop', 'crop_key', 'district', 'upazila', 'quantity', 'unit', 'price', 'available_on', 'is_demo', 'status', 'created_at']);
        if ($request->user()->role === 'farmer') {
            $query->addSelect(['variety', 'description', 'location_detail', 'local_price', 'photo']);
        }
        $query->selectRaw('(price * quantity)::text AS total');
        foreach (['crop', 'district', 'upazila'] as $field) {
            if ($value = trim($request->string($field)->limit(100, '')->toString())) {
                $query->where($field, 'ilike', '%'.$value.'%');
            }
        }
        if ($request->user()->role === 'company') {
            $filters = $request->validate(['min_quantity' => 'nullable|numeric|min:0.01|max:9999999999.99', 'max_price' => 'nullable|numeric|min:0.01|max:9999999999.99']);
            if (isset($filters['min_quantity'])) {
                $query->where('quantity', '>=', $filters['min_quantity']);
            }
            if (isset($filters['max_price'])) {
                $query->where('price', '<=', $filters['max_price']);
            }
        }

        return $query->latest('id')->paginate(25);
    }

    public function listing(Request $request, ?int $listing = null)
    {
        $id = $this->allow($request, 'farmer');
        $data = $request->validate([
            'crop' => 'required|string|max:100', 'unit' => 'required|string|max:30',
            'district' => 'required|string|max:80', 'upazila' => 'required|string|max:80',
            'quantity' => 'required|numeric|decimal:0,2|min:0.01|max:9999999999.99',
            'price' => 'required|numeric|decimal:0,2|min:0.01|max:9999999999.99',
            'available_on' => 'required|date_format:Y-m-d', 'status' => 'required|in:open,closed',
            'expires_on' => 'sometimes|nullable|date_format:Y-m-d|after_or_equal:available_on',
            'crop_key' => ['sometimes', 'nullable', Rule::in(array_keys(PublicCatalog::CROPS))],
            'variety' => 'sometimes|nullable|string|max:100',
            'description' => 'sometimes|nullable|string|max:2000',
            'location_detail' => 'sometimes|nullable|string|max:200',
            'local_price' => 'sometimes|nullable|numeric|decimal:0,2|min:0.01|max:9999999999.99',
            'photo' => PublicCatalog::photoRules(),
        ]);
        if ($key = $data['crop_key'] ?? null) {
            $data['crop'] = PublicCatalog::CROPS[$key][0];
        }
        if ($listing === null) {
            $record = $this->create('crop_listings', $data + ['farmer_id' => $id, 'is_demo' => $request->user()->is_demo]);
            if ($request->attributes->has('workspace_owner')) {
                $this->activity($id, 'demo.crop.published', $record->id);
            }

            return $this->savedListing($record, 201);
        }

        return DB::transaction(function () use ($listing, $id, $data) {
            abort_unless($this->row('crop_listings', $listing, true)->farmer_id === $id, 403);

            return $this->savedListing($this->update('crop_listings', $listing, $data));
        });
    }

    private function savedListing(object $record, int $status = 200)
    {
        $record->total = DB::table('crop_listings')->where('id', $record->id)
            ->selectRaw('(price * quantity)::text AS total')->value('total');

        return response()->json($record, $status);
    }

    public function enquire(Request $request, int $listing)
    {
        $id = $this->allow($request, 'company');
        $data = $request->validate([
            'quantity' => 'required|numeric|decimal:0,2|min:0.01|max:9999999999.99',
            'message' => 'required|string|max:2000',
        ]);

        return DB::transaction(function () use ($listing, $id, $data) {
            $crop = $this->row('crop_listings', $listing, true);
            abort_unless(PublicCatalog::visibleOwners('farmer')->where('id', $crop->farmer_id)->exists(), 409);
            abort_unless($crop->status === 'open' && $this->row('users', $crop->farmer_id)->status === 'active', 409);
            if ((float) $data['quantity'] > (float) $crop->quantity) {
                $message = app()->isLocale('bn')
                    ? 'তালিকায় থাকা পরিমাণের সমান বা কম দিন।'
                    : 'Enter a quantity no greater than the listing quantity.';
                throw ValidationException::withMessages(['quantity' => $message]);
            }
            $enquiry = $this->create('enquiries', $data + ['listing_id' => $listing, 'company_id' => $id]);
            $this->notice($crop->farmer_id, 'enquiry', $enquiry->id);
            $this->activity($id, 'enquiry.created', $enquiry->id);

            return response()->json($enquiry, 201);
        });
    }

    private function scoped(Request $request)
    {
        $id = $this->allow($request, 'farmer', 'company');
        $query = DB::table('enquiries')->join('crop_listings', 'crop_listings.id', '=', 'enquiries.listing_id')
            ->select('enquiries.*', 'crop_listings.crop', 'crop_listings.unit');

        return $request->user()->role === 'company' ? $query->where('company_id', $id) : $query->where('crop_listings.farmer_id', $id);
    }

    public function enquiries(Request $request)
    {
        $filters = $request->validate(['status' => 'nullable|in:pending,answered']);
        $query = $this->scoped($request);
        if ($status = $filters['status'] ?? null) {
            $query->where('enquiries.status', $status);
        }

        return $query->latest('enquiries.id')->paginate(25);
    }

    public function show(Request $request, int $enquiry)
    {
        return response()->json($this->scoped($request)->where('enquiries.id', $enquiry)->first() ?? abort(404));
    }

    public function reply(Request $request, int $enquiry)
    {
        $id = $this->allow($request, 'farmer');
        $data = $request->validate(['reply' => 'required|string|max:2000']);

        return DB::transaction(function () use ($id, $enquiry, $data) {
            $row = $this->row('enquiries', $enquiry, true);
            abort_unless($this->row('crop_listings', $row->listing_id)->farmer_id === $id, 403);
            abort_unless($row->status === 'pending', 409);
            $this->notice($row->company_id, 'enquiry', $enquiry);
            $this->activity($id, 'enquiry.replied', $enquiry);

            return response()->json($this->update('enquiries', $enquiry, $data + ['status' => 'answered']));
        });
    }
}
