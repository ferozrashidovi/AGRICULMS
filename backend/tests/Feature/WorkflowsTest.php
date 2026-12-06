<?php

namespace Tests\Feature;

use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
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
        Http::fake(['api.open-meteo.com/*' => Http::sequence()
            ->push(['current' => ['temperature_2m' => 24], 'current_units' => ['temperature_2m' => '°C']])
            ->push([], 503)]);
        $this->getJson('/api/weather?area=narayanganj')->assertOk()->assertJsonPath('timezone', 'Asia/Dhaka')->assertJsonPath('source', 'Open-Meteo');
        $this->getJson('/api/admin/system')->assertOk()->assertJsonPath('postgres', true)->assertJsonStructure(['api_at', 'weather_at']);
        $this->getJson('/api/weather?area=narayanganj')->assertServiceUnavailable();
    }
}
