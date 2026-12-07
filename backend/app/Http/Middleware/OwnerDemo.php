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
        if (! $request->hasSession() || ! $request->session()->has('demo_profile_id')) {
            return $next($request);
        }

        $identity = Auth::guard('web')->user();
        abort_unless($identity?->is_owner && $identity->role === 'admin' && $identity->status === 'active', 403);
        $profile = User::query()->where('demo_owner_id', $identity->id)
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
