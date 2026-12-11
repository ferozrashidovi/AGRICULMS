<?php

namespace App\Http\Middleware;

use App\Models\User;
use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Symfony\Component\HttpFoundation\Response;

class OwnerDemo
{
    public function handle(Request $request, Closure $next): Response
    {
        if ($request->hasSession() && $request->session()->has('member_profile_id')) {
            $principal = Auth::guard('web')->user();
            $profile = $principal?->status === 'active' && $principal->email_verified_at
                ? User::query()->where('member_user_id', $principal->id)->where('status', 'active')->find($request->session()->get('member_profile_id'))
                : null;
            if ($profile) {
                $request->attributes->set('member_principal', $principal);
                $request->setUserResolver(fn () => $profile);
            } else {
                $request->session()->forget('member_profile_id');
            }
        }
        if (! $request->hasSession() || ! $request->session()->has('demo_profile_id')) {
            return $next($request);
        }

        $identity = Auth::guard('web')->user();
        abort_unless($identity?->status === 'active' && (($identity->is_owner && $identity->role === 'admin')
            || ($identity->role === 'demo_host' && $identity->is_demo)), 403);
        $profile = User::query()->where(fn ($query) => $query->where('demo_owner_id', $identity->id)
            ->orWhere('approval_demo_owner_id', $identity->id))
            ->where('is_demo', true)->where('status', 'active')
            ->whereIn('role', ['farmer', 'officer', 'vendor', 'company'])
            ->find($request->session()->get('demo_profile_id'));
        if (! $profile) {
            $request->session()->forget('demo_profile_id');

            return $next($request);
        }

        $request->attributes->set('workspace_owner', $identity);
        $request->setUserResolver(fn () => $profile);

        return $next($request);
    }
}
