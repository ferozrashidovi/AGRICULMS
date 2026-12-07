<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class Accounts extends Controller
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
        Auth::guard('web')->login($user);
        $request->session()->regenerate();

        return response()->json($user->only(self::FIELDS), 201);
    }

    public function login(Request $request)
    {
        abort_unless($request->hasSession(), 403);
        $data = $request->validate(['email' => 'required|email|max:254', 'password' => 'required|string|max:72', 'remember' => 'sometimes|boolean']);
        $remember = (bool) ($data['remember'] ?? false);
        unset($data['remember']);
        $data['email'] = strtolower($data['email']);
        $guard = Auth::guard('web');
        if (! $guard->attempt($data + ['demo_owner_id' => null], $remember)) {
            throw ValidationException::withMessages(['email' => [__('auth.failed')]]);
        }
        $request->session()->regenerate();
        $request->session()->forget('demo_profile_id');

        $request->setUserResolver(fn () => $guard->user());

        return $this->me($request);
    }

    public function me(Request $request): array
    {
        return $request->user()->only(self::FIELDS) + [
            'owner_access' => (bool) ($request->attributes->get('workspace_owner') ?? $request->user())->is_owner,
            'demo_mode' => $request->attributes->has('workspace_owner'),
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
