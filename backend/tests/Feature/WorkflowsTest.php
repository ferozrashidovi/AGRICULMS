<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\Client\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Str;
use Tests\TestCase;

class WorkflowsTest extends TestCase
{
    use RefreshDatabase;

    protected function beforeRefreshingDatabase(): void
    {
        $this->assertSame('pgsql', DB::connection()->getDriverName());
        $this->assertSame('agriculms_test', DB::connection()->getDatabaseName());
        $identity = DB::selectOne('select current_database() as name');
        $this->assertSame('agriculms_test', $identity->name);
    }

    private function account(string $role, string $status = 'active'): User
    {
        $user = User::factory()->create();
        $user->forceFill(compact('role', 'status'))->save();

        return $user->refresh();
    }

    public function test_registration_permissions_approval_suspension_and_logout(): void
    {
        $session = ['Origin' => 'http://127.0.0.1:3000'];
        $this->getJson('/api/me')->assertUnauthorized();
        $data = ['name' => 'কৃষি কর্মকর্তা', 'email' => 'new@agriculms.test', 'password' => 'testing-only-1234', 'role' => 'admin', 'locale' => 'bn'];
        $this->postJson('/api/register', $data, $session)->assertUnprocessable()->assertJsonValidationErrors('role');
        $data['role'] = 'officer';
        $id = $this->postJson('/api/register', $data, $session)->assertCreated()->assertJsonPath('status', 'pending')->json('id');
        $this->getJson('/api/overview', $session)->assertForbidden();
        $this->patchJson('/api/profile', ['name' => 'কর্মকর্তা', 'locale' => 'en', 'role' => 'admin'], $session)->assertOk()->assertJsonPath('role', 'officer');
        $admin = $this->account('admin');
        $this->actingAs($admin)->patchJson("/api/admin/users/$id", ['status' => 'active'])->assertOk()->assertJsonPath('status', 'active');
        $officer = User::findOrFail($id);
        $this->actingAs($officer)->getJson('/api/overview')->assertOk();
        $this->actingAs($admin)->patchJson("/api/admin/users/$id", ['status' => 'suspended'])->assertOk();
        $this->actingAs($officer->fresh())->getJson('/api/advisories')->assertForbidden();
        $this->postJson('/api/logout', [], $session)->assertNoContent();
        auth()->forgetGuards();
        $this->getJson('/api/overview', $session)->assertUnauthorized();
        $this->actingAs($admin)->patchJson("/api/admin/users/$id", ['status' => 'active'])->assertOk();
    }

    public function test_owner_switches_dedicated_profiles_and_demo_enquiry_is_audited(): void
    {
        $headers = ['Origin' => 'http://127.0.0.1:3000'];
        $farmer = $this->account('farmer');
        $company = $this->account('company');
        $publicListing = $this->actingAs($farmer, 'web')->postJson('/api/listings', [
            'crop' => 'Wheat', 'unit' => 'kg', 'district' => 'Dhaka', 'upazila' => 'Savar',
            'quantity' => 45, 'price' => 25, 'available_on' => '2026-12-25', 'status' => 'open',
            'description' => 'Original listing description',
        ], $headers)->assertCreated()->json('id');
        foreach ([$farmer, $company] as $account) {
            $this->actingAs($account, 'web')->getJson('/api/owner', $headers)->assertForbidden();
            $this->postJson('/api/owner/role', ['role' => 'vendor'], $headers)->assertForbidden();
        }
        $owner = $this->account('admin');
        $owner->forceFill(['is_owner' => true])->save();
        $this->actingAs($owner, 'web')->getJson('/api/owner', $headers)->assertOk();
        foreach (['officer', 'vendor', 'farmer'] as $role) {
            $this->postJson('/api/owner/role', ['role' => $role], $headers)->assertNoContent();
            $this->getJson('/api/me', $headers)->assertOk()->assertJsonPath('role', $role)->assertJsonPath('demo_mode', true);
        }
        $listing = $this->postJson('/api/listings', [
            'crop' => 'Wheat', 'unit' => 'kg', 'district' => 'Dhaka', 'upazila' => 'Savar',
            'quantity' => 40, 'price' => 25, 'available_on' => '2026-12-25', 'status' => 'open',
        ], $headers)->assertCreated()->assertJsonPath('is_demo', true)->json('id');
        $this->getJson("/api/public/crops/$listing")->assertNotFound();
        $this->postJson('/api/owner/role', ['role' => 'company'], $headers)->assertNoContent();
        $scenario = $this->postJson('/api/owner/role', ['role' => 'company', 'listing_id' => $publicListing], $headers)
            ->assertOk()->json('listing_id');
        $this->assertNotEquals($publicListing, $scenario);
        $this->getJson("/api/public/crops/$scenario")->assertNotFound();
        $this->getJson("/api/listings/$scenario", $headers)->assertOk()->assertJsonPath('crop', 'Wheat')
            ->assertJsonPath('description', null);
        $this->postJson("/api/listings/$publicListing/enquiries", ['quantity' => 2, 'message' => 'Blocked'], $headers)
            ->assertConflict();
        $this->assertDatabaseMissing('enquiries', ['listing_id' => $publicListing]);
        $this->getJson("/api/listings/$listing", $headers)->assertOk();
        $enquiry = $this->postJson("/api/listings/$listing/enquiries", ['quantity' => 2, 'message' => 'Demo enquiry'], $headers)
            ->assertCreated()->json('id');
        $this->postJson('/api/owner/role', ['role' => 'farmer'], $headers)->assertNoContent();
        $this->postJson("/api/enquiries/$enquiry/reply", ['reply' => 'Demo reply'], $headers)->assertOk();
        $this->postJson('/api/owner/role', ['role' => 'admin'], $headers)->assertNoContent();
        $this->getJson('/api/owner', $headers)->assertOk();
        $this->assertDatabaseHas('activity', ['owner_id' => $owner->id, 'demo_role' => 'company', 'action' => 'enquiry.created', 'record_id' => $enquiry]);
        $this->assertDatabaseHas('activity', ['owner_id' => $owner->id, 'demo_role' => 'farmer', 'action' => 'enquiry.replied', 'record_id' => $enquiry]);
        $this->postJson('/api/logout', [], $headers)->assertNoContent();
        auth()->forgetGuards();
        $this->getJson('/api/owner', $headers)->assertUnauthorized();
    }

    public function test_guest_workflows_keep_private_links_private_and_average_tracks_changes(): void
    {
        $token = str_repeat('a', 64);
        $guest = ['crop' => 'আমন ধান', 'area' => 'নারায়ণগঞ্জ', 'description' => 'পাতা হলুদ', 'token' => $token];
        $case = $this->postJson('/api/guest/advice', $guest)->assertCreated()->assertJsonMissingPath('token')->json('id');
        $this->postJson('/api/guest/advice', $guest)->assertCreated()->assertJsonPath('id', $case);
        $this->postJson('/api/guest/advice', array_replace($guest, ['description' => 'Different']))->assertConflict();
        $this->postJson('/api/guest/follow', ['token' => str_repeat('b', 64)])->assertNotFound();
        $officer = $this->account('officer');
        $this->actingAs($officer)->getJson('/api/advisories')->assertJsonPath('data.0.id', $case);
        $this->postJson("/api/advisories/$case/claim")->assertOk();
        $this->postJson("/api/advisories/$case/replies", ['message' => 'পরীক্ষার উত্তর', 'resolve' => true])->assertOk();
        $this->postJson('/api/guest/follow', ['token' => $token])->assertOk()->assertJsonPath('record.replies.0', 'পরীক্ষার উত্তর');

        $listing = ['crop' => 'আলু', 'district' => 'নারায়ণগঞ্জ', 'upazila' => 'Sonargaon', 'quantity' => 10,
            'unit' => 'kg', 'display_name' => 'Public seller'];
        $ids = [];
        foreach ([50, 100, 110] as $index => $price) {
            $ids[] = $this->postJson('/api/guest/crop', $listing + ['price' => $price, 'token' => str_repeat((string) $index, 64)])
                ->assertCreated()->json('id');
        }
        $this->getJson('/api/public/crops/'.$ids[0])->assertOk()->assertJsonPath('display_name', 'Public seller')->assertJsonMissingPath('farmer_id');
        $endpoint = '/api/public/asking-prices?district=narayanganj&crop=potato';
        $this->getJson($endpoint)->assertOk()->assertJsonPath('data.0.listing_count', 3)->assertJsonPath('data.0.mean', '86.67');
        $group = '/api/public/asking-prices/listings?district=narayanganj&crop_group=potato&unit=kg&demo=0';
        $this->getJson($group)->assertOk()->assertJsonCount(3, 'data');
        $this->patchJson('/api/guest/manage', ['token' => str_repeat('0', 64), 'price' => 60, 'status' => 'open'])->assertOk();
        $this->getJson($endpoint)->assertJsonPath('data.0.mean', '90.00');
        $this->patchJson('/api/guest/manage', ['token' => str_repeat('1', 64), 'price' => 100, 'status' => 'closed'])->assertOk();
        $this->getJson($endpoint)->assertJsonPath('data.0.mean', '85.00');
        $this->getJson($group)->assertJsonCount(2, 'data');
        $copy = (array) DB::table('crop_listings')->find($ids[0]);
        unset($copy['id']);
        foreach ([['unit' => 'বস্তা'], ['variety' => 'Red'], ['district' => 'Dhaka'], ['expires_on' => now('Asia/Dhaka')->subDay()->toDateString()]] as $different) {
            DB::table('crop_listings')->insert(array_replace($copy, ['price' => 500], $different));
        }
        $this->getJson($group)->assertJsonCount(2, 'data');
        $this->getJson($endpoint)->assertJsonPath('data.0.mean', '85.00');

        $interestToken = str_repeat('c', 64);
        $enquiry = $this->postJson('/api/guest/crop-interest', ['token' => $interestToken, 'listing_id' => $ids[0], 'quantity' => 1, 'message' => 'Available?'])
            ->assertCreated()->json('id');
        $this->postJson("/api/guest/crop-enquiries/$enquiry", ['token' => str_repeat('2', 64), 'reply' => 'Wrong seller'])->assertNotFound();
        $this->postJson("/api/guest/crop-enquiries/$enquiry", ['token' => str_repeat('0', 64), 'reply' => 'Yes'])->assertNoContent();
        $this->postJson('/api/guest/follow', ['token' => $interestToken])->assertJsonPath('record.replies.0', 'Yes');

        $vendor = $this->account('vendor');
        $product = DB::table('products')->insertGetId(['vendor_id' => $vendor->id, 'name' => 'Pump', 'description' => 'Pump',
            'category' => 'machinery', 'price' => 500, 'unit' => 'unit', 'stock' => 6]);
        $equipment = ['token' => str_repeat('d', 64), 'product_id' => $product, 'quantity' => 2];
        $this->postJson('/api/guest/equipment', $equipment)->assertCreated();
        $this->postJson('/api/guest/equipment', $equipment)->assertCreated();
        $this->assertDatabaseCount('product_enquiries', 1);
        $this->assertDatabaseHas('products', ['id' => $product, 'stock' => 6]);
    }

    public function test_company_requirement_response_is_private_and_owned(): void
    {
        $company = $this->account('company');
        $farmer = $this->account('farmer');
        $vendor = $this->account('vendor');
        $data = ['crop' => 'Wheat', 'district' => 'Dhaka', 'unit' => 'kg', 'quantity' => 50,
            'needed_on' => now('Asia/Dhaka')->addDays(3)->toDateString()];
        $requirement = $this->actingAs($company)->postJson('/api/buying-requirements', $data)->assertCreated()->json('id');
        $public = $this->getJson('/api/public/buying-requirements')->assertOk()->assertJsonPath('data.0.id', $requirement);
        $public->assertJsonMissingPath('data.0.company_id');
        $listing = $this->actingAs($farmer)->postJson('/api/listings', array_replace($data, [
            'upazila' => 'Savar', 'price' => 45, 'available_on' => now()->toDateString(), 'status' => 'open',
        ]))->assertCreated()->json('id');
        $response = ['listing_id' => $listing, 'message' => 'Available next week'];
        $url = "/api/buying-requirements/$requirement/responses";
        $this->postJson($url, $response)->assertNoContent();
        $this->postJson($url, $response)->assertNoContent();
        $this->actingAs($vendor)->getJson($url)->assertForbidden();
        $this->actingAs($company)->getJson($url)->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.message', 'Available next week');
    }

    public function test_verified_principal_switches_only_to_an_approved_membership(): void
    {
        $origin = ['Origin' => 'http://127.0.0.1:3000'];
        $farmer = $this->account('farmer');
        $farmer->forceFill(['email_verified_at' => null])->save();
        $this->actingAs($farmer, 'web')->postJson('/api/memberships', ['role' => 'officer'], $origin)->assertForbidden();
        $farmer->forceFill(['email_verified_at' => now()])->save();
        $this->postJson('/api/memberships', ['role' => 'admin'], $origin)->assertUnprocessable();
        $this->postJson('/api/memberships', ['role' => 'officer'], $origin)->assertCreated()->assertJsonPath('status', 'pending');
        $this->postJson('/api/memberships/switch', ['role' => 'officer'], $origin)->assertForbidden();
        $profile = User::query()->where('member_user_id', $farmer->id)->firstOrFail();
        auth()->forgetGuards();
        $this->actingAs($this->account('admin'), 'web')->patchJson("/api/admin/users/{$profile->id}", ['status' => 'active'], $origin)->assertOk();
        auth()->forgetGuards();
        $this->actingAs($farmer, 'web')->postJson('/api/memberships/switch', ['role' => 'officer'], $origin)->assertNoContent();
        $this->getJson('/api/me', $origin)->assertJsonPath('role', 'officer')->assertJsonPath('email', $farmer->email);
        $this->postJson('/api/memberships/switch', ['role' => 'farmer'], $origin)->assertNoContent();
        $this->getJson('/api/me', $origin)->assertJsonPath('role', 'farmer');
    }

    public function test_owner_admin_demo_approves_accounts_and_publishes_labeled_prices(): void
    {
        $origin = ['Origin' => 'http://127.0.0.1:3000'];
        $owner = $this->account('admin');
        $owner->forceFill(['is_owner' => true])->save();
        $this->actingAs($owner, 'web')->postJson('/api/owner/prepare-demo', [], $origin)->assertNoContent();
        $this->getJson('/api/owner?demo=1&resource=orders', $origin)->assertOk()
            ->assertJsonPath('pending', 6)->assertJsonPath('counts.orders', 6)->assertJsonPath('counts.crop_listings', 3);
        $this->getJson('/api/owner?demo=0', $origin)->assertOk()->assertJsonPath('pending', 0)->assertJsonPath('counts.orders', 0);
        $officer = $this->getJson('/api/admin/users?status=pending&role=officer', $origin)->assertOk()->json('data.0.id');
        $role = ['role' => 'officer', 'approved_demo_id' => $officer];
        $this->postJson('/api/owner/role', $role, $origin)->assertNotFound();
        $this->patchJson("/api/admin/users/$officer", ['status' => 'active'], $origin)->assertOk()->assertJsonPath('status', 'active');
        $this->postJson('/api/owner/role', $role, $origin)->assertNoContent();
        $this->getJson('/api/me', $origin)->assertOk()->assertJsonPath('id', $officer)->assertJsonPath('role', 'officer');
        $this->postJson('/api/owner/role', ['role' => 'admin'], $origin)->assertNoContent();
        $prices = $this->getJson('/api/admin/prices?status=pending', $origin)->assertOk()
            ->assertJsonPath('counts.pending', 4)->json('data');
        $price = $prices[0]['id'];
        $this->getJson('/api/prices')->assertOk()->assertJsonCount(0, 'data');
        $this->patchJson("/api/admin/prices/$price/review", ['status' => 'published'], $origin)->assertOk()
            ->assertJsonPath('review_status', 'published')->assertJsonPath('is_demo', true);
        $this->getJson('/api/prices')->assertOk()->assertJsonPath('data.0.id', $price)->assertJsonPath('data.0.is_demo', true);
        $this->getJson('/api/notices', $origin)->assertOk()->assertJsonCount(10, 'data');
        $this->postJson('/api/owner/prepare-demo', [], $origin)->assertNoContent();
        $this->getJson('/api/owner?demo=1', $origin)->assertOk()->assertJsonPath('pending', 5);
        $this->getJson('/api/admin/prices?status=pending', $origin)->assertOk()->assertJsonPath('counts.pending', 3);
        $day = now('Asia/Dhaka')->toDateString();
        $this->getJson("/api/admin/report?from=$day&to=$day&demo=1", $origin)->assertOk()
            ->assertJsonPath('rows.0.orders', 6)->assertJsonPath('rows.0.listings', 3);
        $this->getJson("/api/admin/report?from=$day&to=$day&demo=0", $origin)->assertOk()->assertJsonPath('rows.0.orders', 0);
        auth()->forgetGuards();
        $this->actingAs($this->account('admin'), 'web')->getJson("/api/admin/users/$officer", $origin)->assertNotFound();
        $this->getJson("/api/admin/prices/$price", $origin)->assertNotFound();
    }

    public function test_teacher_demo_has_private_role_profiles_and_no_admin_access(): void
    {
        $origin = ['Origin' => 'http://127.0.0.1:3000'];
        $this->postJson('/api/demo/role', ['role' => 'farmer'], $origin)->assertNoContent();
        $this->getJson('/api/me', $origin)->assertOk()->assertJsonPath('role', 'farmer')->assertJsonPath('teacher_demo', true);
        $requests = $this->getJson('/api/product-enquiries', $origin)->assertOk()->assertJsonCount(4, 'data')->json('data');
        $product = $this->getJson('/api/products', $origin)->assertOk()->json('data.0');
        $id = $this->postJson("/api/products/{$product['id']}/enquiries", [
            'quantity' => 2, 'message' => 'Can I collect this tomorrow?',
        ], $origin)->assertCreated()->json('id');
        $this->getJson("/api/product-enquiries/$id", $origin)->assertOk()->assertJsonPath('message', 'Can I collect this tomorrow?');
        $this->postJson('/api/demo/role', ['role' => 'vendor'], $origin)->assertNoContent();
        $this->getJson('/api/product-enquiries', $origin)->assertOk()->assertJsonCount(5, 'data')
            ->assertJsonPath('data.0.id', $id)->assertJsonPath('data.1.id', $requests[0]['id'])
            ->assertJsonPath('data.1.is_demo', true);
        $this->getJson('/api/notices', $origin)->assertOk()->assertJsonPath('data.0.kind', 'product-enquiry');
        $this->getJson("/api/products/{$product['id']}", $origin)->assertOk()->assertJsonPath('stock', $product['stock']);
        $this->assertDatabaseCount('orders', 1);
        $this->postJson('/api/demo/role', ['role' => 'officer'], $origin)->assertNoContent();
        $this->getJson('/api/me', $origin)->assertOk()->assertJsonPath('role', 'officer');
        $this->getJson('/api/advisories', $origin)->assertOk()->assertJsonCount(1, 'data');
        $this->getJson('/api/owner', $origin)->assertForbidden();
        $this->getJson('/api/public/crops')->assertJsonCount(0, 'data');
        $this->getJson('/api/public/inputs')->assertOk()->assertJsonCount(0, 'data');
        $this->actingAs($this->account('farmer'))->getJson("/api/product-enquiries/$id")->assertNotFound();
        $this->actingAs($this->account('vendor'))->getJson("/api/product-enquiries/$id")->assertNotFound();
    }

    public function test_voice_advisories_and_officer_hours(): void
    {
        $farmer = $this->account('farmer');
        $officer = $this->account('officer');
        $pcm = str_repeat("\0", 160);
        $wav = 'RIFF'.pack('V', 36 + strlen($pcm)).'WAVEfmt '.pack('VvvVVvv', 16, 1, 1, 8000, 16000, 2, 16).'data'.pack('V', strlen($pcm)).$pcm;
        $case = ['crop' => 'Paddy', 'area' => 'Dhaka', 'title' => 'Voice note', 'audio' => base64_encode($wav)];
        $this->actingAs($farmer);
        $this->postJson('/api/advisories', array_replace($case, ['audio' => base64_encode('invalid')]))->assertUnprocessable();
        $id = $this->postJson('/api/advisories', $case)->assertCreated()->assertJsonMissingPath('audio')->json('id');
        $this->getJson("/api/advisories/$id")->assertJsonPath('has_audio', true);
        $this->actingAs($this->account('farmer'))->get("/api/advisories/$id/audio")->assertForbidden();
        $this->actingAs($officer)->get("/api/advisories/$id/audio")->assertOk()->assertContent($wav);
        $this->putJson('/api/consultation-hours', ['periods' => [['day' => 0, 'start' => '12:00', 'end' => '09:00']]])->assertUnprocessable();
        $this->putJson('/api/consultation-hours', ['periods' => [['day' => 0, 'start' => '09:00', 'end' => '12:00']]])->assertNoContent();
        $this->actingAs($farmer)->getJson('/api/consultation-hours')->assertJsonPath('0.periods.0.start', '09:00');
        $date = now('Asia/Dhaka')->toDateString();
        $report = "/api/admin/report?from=$date&to=$date&demo=0";
        $this->getJson($report)->assertForbidden();
        $this->actingAs($this->account('admin'))->getJson($report)->assertOk()->assertJsonPath('rows.0.advisories', 1);
    }

    public function test_replaying_an_advisory_form_returns_the_original_case(): void
    {
        $farmer = $this->account('farmer');
        $this->actingAs($farmer);
        $headers = ['X-Submission-Id' => (string) Str::uuid()];
        $case = ['crop' => 'আমন ধান', 'area' => 'নারায়ণগঞ্জ', 'title' => 'ডেমো আবেদন', 'description' => 'ডেমো বিবরণ'];
        $id = $this->postJson('/api/advisories', $case, $headers)->assertCreated()->json('id');
        $this->postJson('/api/advisories', $case, $headers)->assertCreated()->assertJsonPath('id', $id);
        $this->postJson('/api/advisories', array_replace($case, ['title' => 'বদলানো শিরোনাম']), $headers)->assertConflict();
        $this->assertDatabaseCount('advisories', 1);
        $this->assertDatabaseCount('form_submissions', 1);
    }

    public function test_demo_advisory_reply_persists_and_other_farmer_is_denied(): void
    {
        $farmer = $this->account('farmer');
        $farmer->forceFill(['is_demo' => true])->save();
        $officer = $this->account('officer');
        $otherOfficer = $this->account('officer');
        $otherFarmer = $this->account('farmer');
        $case = $this->actingAs($farmer)->postJson('/api/advisories', [
            'crop' => 'আমন ধান', 'area' => 'নারায়ণগঞ্জ', 'title' => 'আমার আমন ধানের পাতা হলুদ হয়ে যাচ্ছে।',
            'description' => 'ডেমো তথ্য। কিছু গাছের পাতা হলুদ।',
        ])->assertCreated()->assertJsonPath('is_demo', true)->json('id');
        $this->actingAs($otherFarmer)->getJson("/api/advisories/$case")->assertForbidden();
        $this->getJson('/api/advisories')->assertOk()->assertJsonPath('summary.open', 0);
        $this->actingAs($farmer)->getJson('/api/advisories?status=resolved')->assertOk()
            ->assertJsonCount(0, 'data')->assertJsonPath('summary.open', 1);
        $this->actingAs($officer)->postJson("/api/advisories/$case/claim")->assertOk();
        $this->getJson('/api/advisories')->assertOk()->assertJsonPath('summary.assigned', 1);
        $this->actingAs($otherOfficer)->postJson("/api/advisories/$case/claim")->assertConflict();
        $this->postJson("/api/advisories/$case/replies", ['message' => 'ডেমো উত্তর', 'resolve' => true])->assertForbidden();
        $this->actingAs($officer)->postJson("/api/advisories/$case/replies", ['message' => 'ডেমো উত্তর', 'resolve' => true])->assertOk();
        $session = ['Origin' => 'http://127.0.0.1:3000'];
        $this->postJson('/api/logout', [], $session)->assertNoContent();
        auth()->forgetGuards();
        $this->postJson('/api/login', ['email' => $farmer->email, 'password' => 'password'], $session)->assertOk();
        $this->getJson("/api/advisories/$case", $session)->assertOk()->assertJsonPath('replies.0.message', 'ডেমো উত্তর');
        $notice = $this->getJson('/api/notices', $session)->assertOk()->assertJsonPath('data.0.kind', 'advisory')->json('data.0.id');
        $this->actingAs($otherFarmer)->patchJson("/api/notices/$notice")->assertForbidden();
        $this->actingAs($farmer)->patchJson("/api/notices/$notice")->assertOk()->assertJsonPath('record_id', $case);
        $this->assertDatabaseMissing('notices', ['id' => $notice, 'read_at' => null]);
        $this->getJson('/api/notices?status=unread')->assertOk()->assertJsonPath('unread', 0)->assertJsonCount(0, 'data');
    }

    public function test_stock_idempotency_price_snapshot_and_cancellation(): void
    {
        $vendor = $this->account('vendor');
        $otherVendor = $this->account('vendor');
        $farmer = $this->account('farmer');
        $otherFarmer = $this->account('farmer');
        $values = ['name' => 'কোদাল', 'category' => 'যন্ত্রপাতি', 'description' => 'ডেমো', 'unit' => 'টি', 'price' => '180.00', 'stock' => 1, 'available' => true];
        $product = $this->actingAs($vendor)->postJson('/api/products', $values)->assertCreated()->json('id');
        $input = ['product_id' => $product, 'quantity' => 1, 'price' => '180.00', 'submission' => (string) Str::uuid()];
        $order = $this->actingAs($farmer)->postJson('/api/orders', $input)->assertCreated()->json('id');
        $this->postJson('/api/orders', $input)->assertOk()->assertJsonPath('id', $order);
        $this->actingAs($otherFarmer)->postJson('/api/orders', array_replace($input, ['submission' => (string) Str::uuid()]))->assertConflict();
        $this->getJson("/api/orders/$order")->assertForbidden();
        $this->actingAs($otherVendor)->patchJson("/api/orders/$order", ['status' => 'accepted'])->assertForbidden();
        $this->patchJson("/api/products/$product", $values)->assertForbidden();
        $this->actingAs($vendor)->patchJson("/api/orders/$order", ['status' => 'delivered'])->assertConflict();
        $this->patchJson("/api/products/$product", $values + ['expected_stock' => 1])->assertConflict();
        $this->patchJson("/api/orders/$order", ['status' => 'accepted'])->assertOk();
        $this->patchJson("/api/orders/$order", ['status' => 'processing'])->assertOk();
        $this->patchJson("/api/orders/$order", ['status' => 'cancelled'])->assertOk();
        $this->patchJson("/api/orders/$order", ['status' => 'cancelled'])->assertOk();
        $this->assertDatabaseHas('products', ['id' => $product, 'stock' => 1]);
        $this->assertDatabaseCount('orders', 1);
        $this->patchJson("/api/products/$product", array_replace($values, ['price' => '250.00', 'expected_stock' => 1]))->assertOk();
        $this->actingAs($farmer)->getJson("/api/orders/$order")->assertOk()->assertJsonPath('price', '180.00');
        $this->postJson('/api/orders', array_replace($input, ['submission' => (string) Str::uuid()]))->assertConflict();
        $this->assertDatabaseCount('notices', 3);
        $this->actingAs($vendor)->getJson('/api/overview')->assertOk()->assertJsonPath('sales.order_count', 0);
        $second = $this->actingAs($farmer)->postJson('/api/orders', array_replace($input, [
            'price' => '250.00', 'submission' => (string) Str::uuid(),
        ]))->assertCreated()->json('id');
        $this->actingAs($vendor);
        foreach (['accepted', 'processing', 'delivered'] as $status) {
            $this->patchJson("/api/orders/$second", ['status' => $status])->assertOk();
        }
        $this->getJson('/api/orders?status=delivered')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.total', '250.00');
        $this->getJson('/api/overview')->assertOk()->assertJsonPath('sales.order_count', 1)->assertJsonPath('sales.total', '250.00');
    }

    public function test_crop_enquiry_reply_and_closed_listing_rules(): void
    {
        $farmer = $this->account('farmer');
        $company = $this->account('company');
        $otherCompany = $this->account('company');
        $values = ['crop' => 'লাউ', 'unit' => 'কেজি', 'district' => 'নারায়ণগঞ্জ', 'upazila' => 'সোনারগাঁ', 'quantity' => '50.00', 'price' => '36.00', 'available_on' => '2026-12-15', 'status' => 'open'];
        $listing = $this->actingAs($farmer)->postJson('/api/listings', $values)->assertCreated()->json('id');
        $input = ['quantity' => '20.00', 'message' => '২০ কেজি নিতে আগ্রহী।'];
        $enquiry = $this->actingAs($company)->postJson("/api/listings/$listing/enquiries", $input)->assertCreated()->json('id');
        $this->actingAs($otherCompany)->getJson("/api/enquiries/$enquiry")->assertNotFound();
        $this->actingAs($farmer)->postJson("/api/enquiries/$enquiry/reply", ['reply' => 'যোগাযোগ করা যাবে।'])->assertOk();
        $this->patchJson("/api/listings/$listing", array_replace($values, ['status' => 'closed']))->assertOk();
        $this->actingAs($company)->postJson("/api/listings/$listing/enquiries", $input)->assertConflict();
        $this->getJson("/api/listings/$listing")->assertNotFound();
        $this->getJson("/api/enquiries/$enquiry")->assertOk()->assertJsonPath('status', 'answered');
        $this->assertDatabaseHas('crop_listings', ['id' => $listing, 'quantity' => 50]);
        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseCount('notices', 2);
    }

    public function test_market_admin_write_and_weather_success_and_outage(): void
    {
        $admin = $this->account('admin');
        $farmer = $this->account('farmer');
        $quote = ['product' => 'লাউ', 'market' => 'নারায়ণগঞ্জ', 'unit' => 'কেজি', 'price' => '40.00', 'source' => 'ডেমো উৎস', 'observed_on' => '2026-12-01', 'is_demo' => true];
        $this->actingAs($farmer)->postJson('/api/admin/prices', $quote)->assertForbidden();
        $this->getJson('/api/admin/system')->assertForbidden();
        $this->actingAs($admin)->postJson('/api/admin/prices', $quote)->assertCreated();
        $this->getJson('/api/prices')->assertOk()->assertJsonPath('data.0.is_demo', true);
        $this->getJson('/api/prices?area=narayanganj')->assertOk()->assertJsonPath('data.0.market', 'নারায়ণগঞ্জ');
        $this->getJson('/api/prices?area=chattogram')->assertOk()->assertJsonCount(0, 'data');
        $this->postJson('/api/admin/prices', array_replace($quote, ['product' => 'Rice', 'market' => 'Khatunganj', 'area' => 'chattogram', 'is_demo' => false]))->assertCreated();
        $this->getJson('/api/prices?area=chattogram')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.market', 'Khatunganj');
        $this->getJson('/api/prices?area=unsupported')->assertUnprocessable();

        config(['cache.stores.weather' => ['driver' => 'array']]);
        Http::fake(['api.open-meteo.com/*' => Http::sequence()
            ->push(['current' => ['temperature_2m' => 24, 'weather_code' => 2], 'current_units' => ['temperature_2m' => '°C']])
            ->push(['current' => ['temperature_2m' => 26, 'weather_code' => 0], 'current_units' => ['temperature_2m' => '°C']])
            ->push([], 503)
            ->push([], 503)]);
        $first = $this->getJson('/api/weather?area=narayanganj')->assertOk()->assertJsonPath('timezone', 'Asia/Dhaka')
            ->assertJsonPath('source', 'Open-Meteo')->assertJsonPath('stale', false)->json('retrieved_at');
        $this->getJson('/api/weather?area=chattogram')->assertOk()->assertJsonPath('area', 'chattogram')->assertJsonPath('current.temperature_2m', 26);
        $this->getJson('/api/admin/system')->assertOk()->assertJsonPath('postgres', true)->assertJsonStructure(['api_at', 'weather_at']);
        $this->travel(6)->minutes();
        $this->getJson('/api/weather?area=narayanganj')->assertOk()->assertJsonPath('stale', true)->assertJsonPath('current.temperature_2m', 24)->assertJsonPath('retrieved_at', $first);
        $this->getJson('/api/weather?area=dhaka')->assertServiceUnavailable();
    }

    public function test_weather_uses_provider_coordinates_without_using_the_database_session_or_cache(): void
    {
        config([
            'database.connections.unavailable' => ['driver' => 'pgsql', 'host' => '127.0.0.1', 'port' => 1, 'database' => 'unused'],
            'cache.default' => 'database', 'cache.stores.database.connection' => 'unavailable',
            'cache.stores.weather' => ['driver' => 'array'],
            'session.driver' => 'database', 'session.connection' => 'unavailable',
        ]);
        $locations = [
            'dhaka' => [23.8103, 90.4125], 'narayanganj' => [23.6238, 90.5], 'bogura' => [24.8465, 89.3773],
            'rajshahi' => [24.3745, 88.6042], 'rangpur' => [25.7439, 89.2752], 'khulna' => [22.8456, 89.5403],
            'barishal' => [22.701, 90.3535], 'sylhet' => [24.8949, 91.8687], 'chattogram' => [22.3569, 91.7832],
            'mymensingh' => [24.7471, 90.4203],
        ];
        Http::fake(['api.open-meteo.com/*' => Http::response(['current' => ['temperature_2m' => 24, 'weather_code' => 3], 'current_units' => ['temperature_2m' => '°C']])]);
        foreach ($locations as $area => [$latitude, $longitude]) {
            $this->getJson('/api/weather?area='.$area, ['Referer' => 'http://127.0.0.1:3000/updates'])->assertOk()->assertJsonPath('area', $area);
            Http::assertSent(function (Request $request) use ($latitude, $longitude): bool {
                parse_str(parse_url($request->url(), PHP_URL_QUERY), $query);

                return (float) $query['latitude'] === $latitude && (float) $query['longitude'] === $longitude
                    && $query['timezone'] === 'Asia/Dhaka' && str_contains($query['current'], 'weather_code');
            });
        }
        Http::assertSentCount(count($locations));
    }

    public function test_public_crop_pages_expose_only_fields_from_open_real_listings(): void
    {
        $farmer = $this->account('farmer');
        $suspended = $this->account('farmer', 'suspended');
        $values = ['crop' => 'গাজর', 'unit' => 'কেজি', 'district' => 'বগুড়া', 'upazila' => 'শেরপুর',
            'quantity' => 15, 'price' => 35, 'available_on' => '2026-12-08', 'status' => 'open', 'farmer_id' => $farmer->id];
        $open = DB::table('crop_listings')->insertGetId($values);
        $closed = DB::table('crop_listings')->insertGetId(array_replace($values, ['status' => 'closed']));
        $blocked = DB::table('crop_listings')->insertGetId(array_replace($values, ['farmer_id' => $suspended->id]));
        $demo = DB::table('crop_listings')->insertGetId($values + ['is_demo' => true]);
        $this->getJson('/api/public/crops')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $open)->assertJsonMissingPath('data.0.farmer_id');
        $this->getJson('/api/public/crops/'.$open)->assertOk()->assertExactJson([
            'id' => $open, 'crop' => 'গাজর', 'unit' => 'কেজি', 'district' => 'বগুড়া', 'upazila' => 'শেরপুর',
            'price' => '35.00', 'quantity' => '15.00', 'available_on' => '2026-12-08',
            'crop_key' => null, 'is_demo' => false, 'variety' => null, 'description' => null, 'photo' => null, 'display_name' => null, 'total' => '525.0000',
        ]);
        foreach ([$closed, $blocked, $demo] as $id) {
            $this->getJson('/api/public/crops/'.$id)->assertNotFound();
        }
    }

    public function test_public_demo_import_filters_and_real_price_priority(): void
    {
        $admin = $this->account('admin');
        $this->actingAs($admin)->postJson('/api/admin/prices', [
            'area' => 'narayanganj', 'product' => 'পেঁয়াজ', 'market' => 'Sonargaon', 'unit' => 'কেজি',
            'source' => 'Published test source', 'observed_on' => '2026-12-05', 'price' => '74.50', 'is_demo' => false,
        ])->assertCreated();
        $this->artisan('agriculms:public-demo')->expectsOutput('Created 92 labeled public demo records.')->assertSuccessful();
        DB::table('products')->where('demo_key', 'paddy-reaper')->update(['name_bn' => 'ধান কাটার যন্ত্র', 'stock' => 1]);
        $this->artisan('agriculms:public-demo')->expectsOutput('Created 0 labeled public demo records.')->assertSuccessful();
        $this->assertDatabaseHas('products', ['demo_key' => 'paddy-reaper', 'name_bn' => 'ধান কাটার রিপার', 'stock' => 1]);
        $this->assertDatabaseCount('market_prices', 71);
        $this->assertDatabaseCount('crop_listings', 12);
        $this->assertDatabaseCount('products', 10);
        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseCount('enquiries', 0);
        $this->getJson('/api/prices?area=narayanganj&crop=onion&unit=kg&distinct=1')
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.price', '74.50')->assertJsonPath('data.0.is_demo', false);
        $this->getJson('/api/prices?area=narayanganj&distinct=1&limit=4')
            ->assertOk()->assertJsonCount(4, 'data')->assertJsonPath('total', 7)->assertJsonPath('data.0.crop_key', 'onion');
        $this->getJson('/api/prices?area=khulna&crop=onion&unit=kg')
            ->assertOk()->assertJsonPath('data.0.price', '68.00')->assertJsonPath('data.0.source', 'AGRICULMS demo dataset');
        $this->getJson('/api/prices?area=khulna&crop=onion&unit=tonne')->assertOk()->assertJsonCount(0, 'data');
        $this->getJson('/api/public/crops?crop=aman-paddy&district='.urlencode('নারায়ণগঞ্জ'))
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.quantity', '500.00')->assertJsonPath('data.0.is_demo', true);
        $product = $this->getJson('/api/public/inputs?category=machinery&q='.urlencode('পাওয়ার'))
            ->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.price', '135000.00')->json('data.0.id');
        $this->getJson('/api/public/inputs/'.$product)->assertOk()->assertJsonPath('name_bn', 'পাওয়ার টিলার')
            ->assertJsonPath('is_demo', true)->assertJsonMissingPath('vendor_id')->assertJsonMissingPath('demo_key');
    }

    public function test_catalog_publish_replay_and_public_visibility_rules(): void
    {
        $farmer = $this->account('farmer');
        $otherFarmer = $this->account('farmer');
        $vendor = $this->account('vendor');
        $pendingVendor = $this->account('vendor', 'pending');
        $listing = ['crop' => 'Tomatillo', 'unit' => 'kg', 'district' => 'Narayanganj', 'upazila' => 'Sonargaon',
            'quantity' => '500.25', 'price' => '33.10', 'available_on' => '2026-12-06', 'status' => 'open',
            'location_detail' => 'private directions', 'local_price' => '32.00'];
        $headers = ['X-Submission-Id' => (string) Str::uuid()];
        $this->actingAs($farmer)->postJson('/api/listings', $listing + ['photo' => 'data:image/png;base64,QUJD'], $headers)
            ->assertUnprocessable()->assertJsonValidationErrors('photo');
        $photo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aVd0AAAAASUVORK5CYII=';
        $listing['photo'] = $photo;
        $id = $this->postJson('/api/listings', $listing, $headers)->assertCreated()->assertJsonPath('total', '16558.2750')->json('id');
        $this->postJson('/api/listings', $listing, $headers)->assertCreated()->assertJsonPath('id', $id);
        $this->getJson('/api/public/crops?crop=Tomatillo')->assertOk()->assertJsonCount(1, 'data')->assertJsonMissingPath('data.0.photo');
        $this->getJson('/api/public/crops/'.$id)->assertOk()->assertJsonPath('photo', $photo)->assertJsonMissingPath('local_price')
            ->assertJsonMissingPath('location_detail')->assertJsonMissingPath('farmer_id');
        $this->actingAs($otherFarmer)->patchJson('/api/listings/'.$id, $listing)->assertForbidden();
        $this->actingAs($farmer)->patchJson('/api/listings/'.$id, array_replace($listing, ['status' => 'closed']))->assertOk();
        $this->getJson('/api/public/crops/'.$id)->assertNotFound();

        $machine = ['name' => 'Test power tiller', 'category' => 'machinery', 'description' => 'Test machine',
            'unit' => 'unit', 'area' => 'Khulna', 'price' => '135000', 'stock' => 1, 'available' => true,
            'brand_model' => 'Test model', 'condition' => 'used', 'specifications' => 'Supplied by vendor'];
        $this->actingAs($pendingVendor)->postJson('/api/products', $machine)->assertForbidden();
        $product = $this->actingAs($vendor)->postJson('/api/products', $machine)->assertCreated()->json('id');
        $this->getJson('/api/public/inputs/'.$product)->assertOk()->assertJsonPath('condition', 'used')->assertJsonMissingPath('vendor_id');
        $this->actingAs($farmer)->postJson('/api/orders', [
            'product_id' => $product, 'quantity' => 1, 'price' => '135000', 'submission' => (string) Str::uuid(),
        ])->assertCreated();
        $this->getJson('/api/public/inputs/'.$product)->assertOk()->assertJsonPath('stock', 0);
        $this->actingAs($vendor)->getJson('/api/orders')->assertOk()->assertJsonPath('data.0.product_id', $product);
        $this->getJson('/api/products/'.$product)->assertOk()->assertJsonPath('stock', 0);
        $this->patchJson('/api/products/'.$product, array_replace($machine, ['stock' => 0, 'available' => false, 'expected_stock' => 0]))->assertOk();
        $this->getJson('/api/public/inputs/'.$product)->assertNotFound();
    }
}
