<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class Accounts extends Records
{
    public const ROLES = ['farmer', 'officer', 'vendor', 'company', 'admin'];

    public const FIELDS = ['id', 'name', 'email', 'role', 'status', 'locale', 'is_demo'];

    public function register(Request $request)
    {
        abort_unless($request->hasSession(), 403);
        if (is_string($request->input('email'))) {
            $request->merge(['email' => strtolower($request->input('email'))]);
        }
        $data = $request->validate([
            'name' => 'required|string|max:100',
            'email' => 'required|email|max:254|unique:users',
            'password' => 'required|string|min:10|max:72',
            'role' => ['required', Rule::in(array_slice(self::ROLES, 0, 4))],
            'locale' => 'required|in:bn,en',
        ]);
        $user = new User;
        $user->forceFill($data + ['status' => $data['role'] === 'farmer' ? 'active' : 'pending', 'is_demo' => false])->save();
        if ($user->status === 'pending') {
            $this->notifyAccountReview($user->id);
        }
        Auth::guard('web')->login($user);
        $request->session()->regenerate();
        $request->session()->forget(['demo_profile_id', 'member_profile_id']);

        return response()->json($user->only(self::FIELDS), 201);
    }

    public function login(Request $request)
    {
        abort_unless($request->hasSession(), 403);
        $data = $request->validate(['email' => 'required|email|max:254', 'password' => 'required|string|max:72', 'remember' => 'sometimes|boolean',
            'preferred_role' => 'nullable|in:farmer,officer,vendor,company']);
        $remember = (bool) ($data['remember'] ?? false);
        $preferred = $data['preferred_role'] ?? null;
        unset($data['remember'], $data['preferred_role']);
        $data['email'] = strtolower($data['email']);
        $guard = Auth::guard('web');
        if (! $guard->attempt($data + ['demo_owner_id' => null, 'approval_demo_owner_id' => null, 'member_user_id' => null, fn ($query) => $query->where('role', '<>', 'demo_host')], $remember)) {
            throw ValidationException::withMessages(['email' => [__('auth.failed')]]);
        }
        $request->session()->regenerate();
        $request->session()->forget(['demo_profile_id', 'member_profile_id']);

        $principal = $guard->user();
        $profile = $principal->email_verified_at && $principal->status === 'active' && $preferred && $preferred !== $principal->role
            ? User::query()->where('member_user_id', $principal->id)->where('role', $preferred)->where('status', 'active')->first()
            : null;
        if ($profile) {
            $request->session()->put('member_profile_id', $profile->id);
            $request->attributes->set('member_principal', $principal);
        }
        $request->setUserResolver(fn () => $profile ?? $principal);

        return $this->me($request);
    }

    public function me(Request $request): array
    {
        $account = $request->user()->only(self::FIELDS);
        if ($principal = $request->attributes->get('member_principal')) {
            $account['email'] = $principal->email;
        }

        return $account + [
            'owner_access' => (bool) ($request->attributes->get('workspace_owner') ?? $request->user())->is_owner,
            'demo_mode' => $request->attributes->has('workspace_owner'),
            'teacher_demo' => $request->attributes->get('workspace_owner')?->role === 'demo_host',
        ];
    }

    public function profile(Request $request)
    {
        $user = $request->user();
        abort_if($user->status === 'suspended', 403);
        $user->forceFill($request->validate(['name' => 'required|string|max:100', 'locale' => 'required|in:bn,en']))->save();

        return $this->me($request);
    }

    public function logout(Request $request)
    {
        Auth::guard('web')->logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->noContent();
    }
}
