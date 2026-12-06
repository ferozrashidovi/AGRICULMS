<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\Response;

class ReplayFormSubmission
{
    public function handle(Request $request, Closure $next): Response
    {
        $key = $request->header('X-Submission-Id');
        if ($key === null) {
            return $next($request);
        }
        abort_unless(Str::isUuid($key), 422);
        $id = $request->user()->id;
        $fingerprint = hash('sha256', $request->method().' '.$request->path()."\n".$request->getContent());

        return DB::transaction(function () use ($request, $next, $key, $id, $fingerprint) {
            $owner = DB::table('users')->where('id', $id)->lockForUpdate()->first();
            abort_unless($owner?->status === 'active', 403);
            $identity = ['user_id' => $id, 'submission' => $key];
            $saved = DB::table('form_submissions')->where($identity)->first();
            if ($saved) {
                abort_unless(hash_equals($saved->fingerprint, $fingerprint), 409);

                return response($saved->response, $saved->status, ['Content-Type' => 'application/json']);
            }
            $response = $next($request);
            if ($response->isSuccessful() && $response->headers->get('Content-Type') === 'application/json') {
                DB::table('form_submissions')->insert($identity + [
                    'fingerprint' => $fingerprint, 'status' => $response->getStatusCode(),
                    'response' => $response->getContent(), 'created_at' => now(),
                ]);
            }

            return $response;
        });
    }
}
