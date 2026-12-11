<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class TeacherDemo extends OwnerCenter
{
    public function enter(Request $request)
    {
        abort_unless($request->hasSession(), 403);
        $data = $request->validate(['role' => 'required|in:farmer,officer,vendor,company']);
        $guard = Auth::guard('web');
        $operator = $guard->user();
        abort_if($operator && ($operator->role !== 'demo_host' || ! $operator->is_demo || $operator->status !== 'active'), 409);
        [$host, $profile] = DB::transaction(function () use ($operator, $data) {
            $host = $operator ? User::query()->lockForUpdate()->findOrFail($operator->id) : new User;
            if (! $operator) {
                $host->forceFill(['name' => 'Demo session', 'email' => Str::uuid().'@demo.agriculms.invalid',
                    'password' => Str::random(64), 'role' => 'demo_host', 'status' => 'active', 'is_demo' => true, 'locale' => 'bn'])->save();
                $farmer = $this->profile($host, 'farmer');
                $this->create('advisories', ['farmer_id' => $farmer->id, 'crop' => 'আমন ধান', 'area' => 'নারায়ণগঞ্জ',
                    'title' => 'ডেমো · আমন ধানের পাতা হলুদ', 'description' => 'কিছু গাছের নিচের পাতা হলুদ হয়ে যাচ্ছে।', 'is_demo' => true]);
                $crop = $this->create('crop_listings', ['farmer_id' => $farmer->id, 'crop' => 'Aman paddy', 'crop_key' => 'aman-paddy',
                    'district' => 'Narayanganj', 'upazila' => 'Sonargaon', 'quantity' => 120, 'unit' => 'kg', 'price' => 35,
                    'available_on' => now('Asia/Dhaka')->toDateString(), 'is_demo' => true]);
                $vendor = $this->profile($host, 'vendor');
                $product = $this->create('products', ['vendor_id' => $vendor->id, 'name' => 'Irrigation pump', 'name_bn' => 'সেচ পাম্প',
                    'description' => 'Demo equipment', 'category' => 'machinery', 'unit' => 'unit', 'price' => 18000, 'stock' => 4,
                    'area' => 'narayanganj', 'is_demo' => true]);
                $buyer = $this->profile($host, 'company');
                $enquiry = $this->create('enquiries', ['listing_id' => $crop->id, 'company_id' => $buyer->id,
                    'quantity' => 25, 'message' => 'ডেমো · ২৫ কেজি আমন ধান পাওয়া যাবে?', 'reply' => 'হ্যাঁ, এই সপ্তাহে পাওয়া যাবে।', 'status' => 'answered']);
                $this->notice($buyer->id, 'enquiry', $enquiry->id);
                $order = $this->create('orders', ['farmer_id' => $farmer->id, 'vendor_id' => $vendor->id, 'product_id' => $product->id,
                    'product_name' => $product->name, 'quantity' => 1, 'price' => $product->price, 'unit' => $product->unit,
                    'submission' => Str::uuid(), 'status' => 'accepted']);
                $this->update('products', $product->id, ['stock' => 3]);
                $this->notice($farmer->id, 'order', $order->id);
            }

            $this->seedProductEnquiries($host);

            return [$host, $this->profile($host, $data['role'])];
        });
        if (! $operator) {
            $guard->login($host);
        }
        $request->session()->put('demo_profile_id', $profile->id);
        $request->session()->regenerate(true);

        return response()->noContent();
    }
}
