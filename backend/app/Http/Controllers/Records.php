<?php

namespace App\Http\Controllers;

use Illuminate\Support\Facades\DB;

abstract class Records extends Controller
{
    protected function allow($request, string ...$roles): int
    {
        $user = $request->user();
        abort_unless($user->status === 'active' && in_array($user->role, $roles, true), 403);

        return $user->id;
    }

    protected function row(string $table, int $id, bool $lock = false): object
    {
        $query = DB::table($table)->where('id', $id);

        return ($lock ? $query->lockForUpdate() : $query)->first() ?? abort(404);
    }

    protected function create(string $table, array $data): object
    {
        $id = DB::table($table)->insertGetId($data + ['created_at' => now(), 'updated_at' => now()]);

        return $this->row($table, $id);
    }

    protected function update(string $table, int $id, array $data): object
    {
        DB::table($table)->where('id', $id)->update($data + ['updated_at' => now()]);

        return $this->row($table, $id);
    }

    protected function notice(int $user, string $kind, int $record): void
    {
        DB::table('notices')->insert(['user_id' => $user, 'kind' => $kind, 'record_id' => $record, 'created_at' => now()]);
    }

    protected function notifyAccountReview(int $record): void
    {
        foreach (DB::table('users')->where('role', 'admin')->where('status', 'active')->pluck('id') as $admin) {
            $this->notice($admin, 'account-review', $record);
        }
    }

    protected function activity(int $user, string $action, int $record): void
    {
        $owner = request()->attributes->get('workspace_owner');
        DB::table('activity')->insert(['user_id' => $user, 'action' => $action, 'record_id' => $record, 'created_at' => now(),
            'owner_id' => $owner?->id, 'demo_role' => $owner ? request()->user()->role : null]);
    }
}
