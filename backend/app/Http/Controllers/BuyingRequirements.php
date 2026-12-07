<?php

namespace App\Http\Controllers;

use App\Support\PublicCatalog;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class BuyingRequirements extends Records
{
    private function requirements()
    {
        return DB::table('buying_requirements')->whereIn('company_id', PublicCatalog::visibleOwners('company'));
    }

    public function browse()
    {
        return $this->requirements()->whereDate('needed_on', '>=', now('Asia/Dhaka')->toDateString())
            ->join('users', 'users.id', '=', 'buying_requirements.company_id')
            ->select(['buying_requirements.id', 'crop', 'district', 'unit', 'quantity', 'needed_on', 'users.name as company'])
            ->latest('buying_requirements.id')->paginate(12);
    }

    public function workspace(Request $request)
    {
        $id = $this->allow($request, 'farmer', 'company');
        if ($request->user()->role === 'farmer') {
            return $this->browse();
        }

        return $this->requirements()->where('company_id', $id)->latest('id')->paginate(12);
    }

    public function publish(Request $request)
    {
        $id = $this->allow($request, 'company');
        $fields = $request->validate(['crop' => 'required|string|max:100', 'district' => 'required|string|max:80',
            'unit' => 'required|string|max:30', 'quantity' => 'required|numeric|decimal:0,2|min:0.01|max:9999999999.99',
            'needed_on' => 'required|date_format:Y-m-d|after_or_equal:'.now('Asia/Dhaka')->toDateString()]);

        return response()->json($this->create('buying_requirements', $fields + ['company_id' => $id]), 201);
    }

    public function respond(Request $request, int $requirement)
    {
        $id = $this->allow($request, 'farmer');
        $fields = $request->validate(['listing_id' => 'required|integer|min:1', 'message' => 'required|string|max:1000']);
        abort_unless($this->requirements()->whereDate('needed_on', '>=', now('Asia/Dhaka')->toDateString())->find($requirement), 404);
        abort_unless(DB::table('crop_listings')->where('farmer_id', $id)->where('status', 'open')->find($fields['listing_id']), 404);
        DB::table('requirement_responses')->insertOrIgnore($fields + ['requirement_id' => $requirement, 'created_at' => now(), 'updated_at' => now()]);

        return response()->noContent();
    }

    public function responses(Request $request, int $requirement)
    {
        $id = $this->allow($request, 'company');
        abort_unless($this->requirements()->where('company_id', $id)->find($requirement), 404);

        return DB::table('requirement_responses')->where('requirement_id', $requirement)
            ->join('crop_listings', 'crop_listings.id', '=', 'requirement_responses.listing_id')
            ->select(['requirement_responses.id', 'listing_id', 'message', 'crop', 'district', 'quantity', 'unit', 'price'])
            ->latest('requirement_responses.id')->paginate(12);
    }
}
