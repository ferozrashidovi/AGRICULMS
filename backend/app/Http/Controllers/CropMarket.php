<?php

namespace App\Http\Controllers;

use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class CropMarket extends Records
{
    private function publishableListings(): Builder
    {
        return DB::table('crop_listings')->where('status', 'open')
            ->whereIn('farmer_id', DB::table('users')->where('status', 'active')->select('id'));
    }

    private function publicCropQuery(): Builder
    {
        return $this->publishableListings()->where('is_demo', false)
            ->select(['id', 'crop', 'district', 'upazila', 'quantity', 'unit', 'price', 'available_on']);
    }

    public function publicListings()
    {
        return $this->publicCropQuery()->latest('id')->paginate(12);
    }

    public function publicListing(int $listing)
    {
        $crop = $this->publicCropQuery()->find($listing);
        abort_unless($crop, 404);

        return response()->json($crop);
    }

    public function showListing(Request $request, int $listing)
    {
        $id = $this->allow($request, 'farmer', 'company');
        $crop = $this->row('crop_listings', $listing);
        $visible = $request->user()->role === 'farmer'
            ? $crop->farmer_id === $id
            : $crop->status === 'open' && $this->row('users', $crop->farmer_id)->status === 'active';
        abort_unless($visible, 404);

        return response()->json($crop);
    }

    public function listings(Request $request)
    {
        $id = $this->allow($request, 'farmer', 'company');
        $query = $request->user()->role === 'farmer'
            ? DB::table('crop_listings')->where('farmer_id', $id)
            : $this->publishableListings();
        foreach (['crop', 'district', 'upazila'] as $field) {
            if ($value = trim($request->string($field)->limit(100, '')->toString())) {
                $query->where($field, 'ilike', '%'.$value.'%');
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
        ]);
        if ($listing === null) {
            return response()->json($this->create('crop_listings', $data + ['farmer_id' => $id, 'is_demo' => $request->user()->is_demo]), 201);
        }

        return DB::transaction(function () use ($listing, $id, $data) {
            abort_unless($this->row('crop_listings', $listing, true)->farmer_id === $id, 403);

            return response()->json($this->update('crop_listings', $listing, $data));
        });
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
        return $this->scoped($request)->latest('enquiries.id')->paginate(25);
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
