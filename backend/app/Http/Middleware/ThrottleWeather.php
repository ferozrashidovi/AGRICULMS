<?php

namespace App\Http\Middleware;

use Illuminate\Cache\CacheManager;
use Illuminate\Cache\RateLimiter;
use Illuminate\Routing\Middleware\ThrottleRequests;

class ThrottleWeather extends ThrottleRequests
{
    public function __construct(CacheManager $cache)
    {
        parent::__construct(new RateLimiter($cache->store('weather')));
    }

    protected function resolveRequestSignature($request): string
    {
        return hash('sha256', $request->route()->getDomain().'|'.$request->ip());
    }
}
