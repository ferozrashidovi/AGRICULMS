<?php

namespace App\Http\Controllers;

use App\Models\User;
use App\Support\PublicCatalog;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class GuestWorkflows extends Records
{
    public function submit(Request $request, string $kind)
    {
        $fields = match ($kind) {
            'advice' => ['crop' => 'required|string|max:100', 'area' => 'required|string|max:150', 'description' => 'required|string|max:4000'],
            'crop' => ['crop' => 'required|string|max:100', 'district' => 'required|string|max:80', 'upazila' => 'required|string|max:80',
                'quantity' => 'required|numeric|decimal:0,2|min:0.01|max:9999999999.99', 'unit' => 'required|string|max:30',
                'price' => 'required|numeric|decimal:0,2|min:0.01|max:9999999999.99', 'variety' => 'nullable|string|max:100'],
            'equipment' => ['product_id' => 'required|integer|min:1', 'quantity' => 'required|numeric|decimal:0,2|min:0.01|max:9999999999.99',
                'message' => 'nullable|string|max:1000'],
            'crop-interest' => ['listing_id' => 'required|integer|min:1', 'quantity' => 'required|numeric|decimal:0,2|min:0.01|max:9999999999.99',
                'message' => 'required|string|max:1000'],
        };
        $data = $request->validate($fields + ['token' => 'required|regex:/\A[a-f0-9]{64}\z/',
            'display_name' => ['nullable', 'string', 'max:80', 'not_regex:/@|(?:\p{N}[\s().-]*){7}/u']]);
        $hash = hash('sha256', $data['token']);
        unset($data['token']);
        $payload = hash('sha256', json_encode($data, JSON_THROW_ON_ERROR));

        return DB::transaction(function () use ($hash, $data, $kind, $payload) {
            DB::select('select pg_advisory_xact_lock(hashtext(?))', [$hash]);
            $prior = DB::table('guest_links')->where('token_hash', $hash)->first();
            if ($prior) {
                abort_unless($prior->kind === $kind && hash_equals($prior->payload_hash, $payload), 409);

                return response()->json(['id' => $prior->record_id], 201);
            }
            $id = match ($kind) {
                'advice' => $this->advisory($data),
                'crop' => $this->crop($data),
                'equipment' => $this->equipment($data),
                'crop-interest' => $this->cropInterest($data),
            };
            DB::table('guest_links')->insert(['token_hash' => $hash, 'kind' => $kind, 'record_id' => $id, 'payload_hash' => $payload]);

            return response()->json(['id' => $id], 201);
        });
    }

    public function follow(Request $request)
    {
        $link = $this->privateLink($request);
        if ($link->kind === 'advice') {
            $record = DB::table('advisories')->select(['id', 'crop', 'area', 'description', 'status'])->find($link->record_id) ?? abort(404);
            $record->replies = DB::table('advisory_replies')->where('advisory_id', $record->id)->orderBy('id')->pluck('message');
        } elseif ($link->kind === 'crop') {
            $record = DB::table('crop_listings')->select(['id', 'crop', 'price', 'status'])->find($link->record_id) ?? abort(404);
            $record->enquiries = DB::table('enquiries')->where('listing_id', $record->id)
                ->latest('id')->limit(25)->get(['id', 'quantity', 'message', 'reply']);
        } else {
            abort_unless($link->kind === 'crop-interest', 404);
            $record = DB::table('enquiries')->join('crop_listings', 'crop_listings.id', '=', 'enquiries.listing_id')
                ->select(['enquiries.id', 'crop_listings.crop', 'enquiries.message as description', 'enquiries.reply', 'enquiries.status'])
                ->where('enquiries.id', $link->record_id)->first() ?? abort(404);
            $record->replies = $record->reply === null ? [] : [$record->reply];
            unset($record->reply);
        }

        return response()->json(['kind' => $link->kind, 'record' => $record])->header('Cache-Control', 'private, no-store');
    }

    public function manage(Request $request)
    {
        $link = $this->privateLink($request);
        abort_unless($link->kind === 'crop', 404);
        $data = $request->validate(['price' => 'required|numeric|decimal:0,2|min:0.01|max:9999999999.99', 'status' => 'required|in:open,closed']);
        $record = $this->update('crop_listings', $link->record_id, $data);

        return response()->json(['id' => $record->id, 'price' => $record->price, 'status' => $record->status])->header('Cache-Control', 'private, no-store');
    }

    public function cropReply(Request $request, int $enquiry)
    {
        $link = $this->privateLink($request);
        abort_unless($link->kind === 'crop', 404);
        $data = $request->validate(['reply' => 'required|string|max:2000']);

        return DB::transaction(function () use ($link, $data, $enquiry) {
            $record = DB::table('enquiries')->where('listing_id', $link->record_id)->lockForUpdate()->find($enquiry) ?? abort(404);
            abort_unless($record->status === 'pending' || $record->reply === $data['reply'], 409);
            if ($record->status === 'pending') {
                $this->update('enquiries', $enquiry, $data + ['status' => 'answered']);
                $this->notice($record->company_id, 'enquiry', $enquiry);
            }

            return response()->noContent();
        });
    }

    public function requirementReply(Request $request, int $requirement)
    {
        $link = $this->privateLink($request);
        abort_unless($link->kind === 'crop', 404);
        $data = $request->validate(['message' => 'required|string|max:1000']);
        abort_unless(DB::table('buying_requirements')->whereIn('company_id', PublicCatalog::visibleOwners('company'))
            ->whereDate('needed_on', '>=', now('Asia/Dhaka')->toDateString())->find($requirement), 404);
        abort_unless(DB::table('crop_listings')->where('status', 'open')
            ->where(fn ($period) => $period->whereNull('expires_on')->orWhere('expires_on', '>=', now('Asia/Dhaka')->toDateString()))
            ->find($link->record_id), 404);
        DB::table('requirement_responses')->insertOrIgnore($data + ['requirement_id' => $requirement, 'listing_id' => $link->record_id,
            'created_at' => now(), 'updated_at' => now()]);

        return response()->noContent();
    }

    private function privateLink(Request $request): object
    {
        $data = $request->validate(['token' => 'required|regex:/\A[a-f0-9]{64}\z/']);

        return DB::table('guest_links')->where('token_hash', hash('sha256', $data['token']))->first() ?? abort(404);
    }

    private function guestProfile(?string $name, string $role = 'farmer'): int
    {
        $farmer = new User;
        $farmer->forceFill(['name' => $name ?? 'Guest', 'email' => Str::uuid().'@guest.agriculms.invalid',
            'password' => Str::random(64), 'role' => $role, 'status' => 'active'])->save();

        return $farmer->id;
    }

    private function advisory(array $data): int
    {
        $farmer = $this->guestProfile($data['display_name'] ?? null);
        unset($data['display_name']);

        return $this->create('advisories', $data + ['farmer_id' => $farmer, 'title' => Str::limit($data['description'], 180)])->id;
    }

    private function crop(array $data): int
    {
        foreach (PublicCatalog::CROPS as $key => $aliases) {
            if (in_array(PublicCatalog::normalized([$data['crop']])[0], PublicCatalog::normalized($aliases), true)) {
                $data['crop_key'] = $key;
                $data['crop'] = $aliases[0];
                break;
            }
        }

        return $this->create('crop_listings', $data + ['farmer_id' => $this->guestProfile($data['display_name'] ?? null),
            'available_on' => now('Asia/Dhaka')->toDateString(), 'status' => 'open'])->id;
    }

    private function equipment(array $data): int
    {
        $items = DB::table('products')->where('available', true)->whereIn('vendor_id', PublicCatalog::visibleOwners('vendor'));
        abort_unless(PublicCatalog::publicSamples($items)->where('id', $data['product_id'])->exists(), 404);

        return $this->create('product_enquiries', $data)->id;
    }

    private function cropInterest(array $data): int
    {
        $listing = PublicCatalog::publicSamples(DB::table('crop_listings')->where('status', 'open')
            ->whereIn('farmer_id', PublicCatalog::visibleOwners('farmer')))
            ->where(fn ($available) => $available->whereNull('expires_on')->orWhere('expires_on', '>=', now('Asia/Dhaka')->toDateString()))
            ->lockForUpdate()->find($data['listing_id']) ?? abort(404);
        if ((float) $data['quantity'] > (float) $listing->quantity) {
            throw ValidationException::withMessages([
                'quantity' => 'Requested quantity exceeds the quantity listed.',
            ]);
        }
        $company = $this->guestProfile($data['display_name'] ?? null, 'company');
        unset($data['display_name']);
        $enquiry = $this->create('enquiries', $data + ['company_id' => $company]);
        $this->notice($listing->farmer_id, 'enquiry', $enquiry->id);

        return $enquiry->id;
    }
}
