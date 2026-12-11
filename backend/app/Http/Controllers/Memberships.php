<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Mail;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\Str;

class Memberships extends Records
{
    private const ROLES = 'farmer,officer,vendor,company';

    private function principal(): User
    {
        $user = Auth::guard('web')->user();
        abort_unless($user && $user->status === 'active' && ! $user->is_demo && ! $user->is_owner && $user->role !== 'admin', 403);

        return $user;
    }

    public function index()
    {
        $user = $this->principal();

        return ['verified' => $user->email_verified_at !== null, 'memberships' => [
            ['role' => $user->role, 'status' => $user->status],
            ...User::query()->where('member_user_id', $user->id)->get(['role', 'status'])->toArray(),
        ]];
    }

    public function sendVerification()
    {
        $user = $this->principal();
        abort_if(config('mail.default') === 'log', 503);
        $url = URL::temporarySignedRoute('agriculms.verify', now()->addMinutes(45), [
            'user' => $user->id, 'email_hash' => hash('sha256', $user->email),
        ]);
        Mail::raw("Open this link to confirm your AGRICULMS email:\n".$url,
            fn ($message) => $message->to($user->email)->subject('Verify your AGRICULMS email'));

        return response()->noContent();
    }

    public function verify(Request $request, int $user)
    {
        $record = User::query()->whereNull('member_user_id')->findOrFail($user);
        abort_unless(hash_equals(hash('sha256', $record->email), (string) $request->query('email_hash')), 403);
        $record->forceFill(['email_verified_at' => now()])->save();

        return redirect(rtrim(config('cors.allowed_origins.0'), '/').'/account?section=profile');
    }

    public function apply(Request $request)
    {
        $user = $this->principal();
        abort_unless($user->email_verified_at, 403);
        $role = $request->validate(['role' => 'required|in:'.self::ROLES])['role'];
        abort_if($role === $user->role, 409);
        $profile = DB::transaction(function () use ($user, $role) {
            User::query()->lockForUpdate()->findOrFail($user->id);
            $existing = User::query()->where('member_user_id', $user->id)->where('role', $role)->first();
            if ($existing) {
                return $existing;
            }
            $member = new User;
            $member->forceFill(['member_user_id' => $user->id, 'name' => $user->name, 'email' => Str::uuid().'@members.agriculms.invalid',
                'password' => Str::random(64), 'role' => $role, 'locale' => $user->locale, 'status' => 'pending'])->save();
            $this->notifyAccountReview($member->id);

            return $member;
        });

        return response()->json($profile->only(['role', 'status']), 201);
    }

    public function switch(Request $request)
    {
        $user = $this->principal();
        $role = $request->validate(['role' => 'required|in:'.self::ROLES])['role'];
        if ($role === $user->role) {
            $request->session()->forget('member_profile_id');
        } else {
            abort_unless($user->email_verified_at, 403);
            $profile = User::query()->where('member_user_id', $user->id)->where('role', $role)->where('status', 'active')->first();
            abort_unless($profile, 403);
            $request->session()->put('member_profile_id', $profile->id);
        }
        $request->session()->regenerate(true);

        return response()->noContent();
    }
}
