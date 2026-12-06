<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\App;

class AccountLocale
{
    public function handle(Request $request, Closure $next)
    {
        App::setLocale($request->getPreferredLanguage(['bn', 'en']) ?? 'bn');

        return $next($request);
    }
}
