<?php

namespace App\Http\Controllers;

use App\Support\PublicCatalog;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class Advisories extends Records
{
    public function index(Request $request)
    {
        $id = $this->allow($request, 'farmer', 'officer');
        $query = DB::table('advisories');
        $request->user()->role === 'farmer'
            ? $query->where('farmer_id', $id)
            : $query->whereIn('farmer_id', PublicCatalog::visibleOwners('farmer'))
                ->where(fn ($scope) => $scope->where('status', 'open')->orWhere('officer_id', $id));

        $totals = (clone $query)->selectRaw('status, count(*) as total')->groupBy('status')->pluck('total', 'status');
        $summary = [];
        foreach (['open', 'assigned', 'resolved'] as $status) {
            $summary[$status] = (int) $totals->get($status, 0);
        }

        $filters = $request->validate(['status' => 'nullable|in:open,assigned,resolved', 'q' => 'nullable|string|max:100']);
        if (! empty($filters['status'])) {
            $query->where('status', $filters['status']);
        }
        if (! empty($filters['q'])) {
            $search = '%'.$filters['q'].'%';
            $query->where(fn ($scope) => $scope->where('title', 'ilike', $search)->orWhere('crop', 'ilike', $search)->orWhere('area', 'ilike', $search));
        }

        return $query->latest('id')->paginate(25)->toArray() + ['summary' => $summary];
    }

    public function store(Request $request)
    {
        $id = $this->allow($request, 'farmer');
        $data = $request->validate([
            'crop' => 'required|string|max:100', 'area' => 'required|string|max:150',
            'title' => 'required|string|max:200', 'description' => 'required|string|max:4000',
        ]);
        $case = $this->create('advisories', $data + ['farmer_id' => $id, 'is_demo' => $request->user()->is_demo]);
        if ($request->attributes->has('workspace_owner')) {
            $this->activity($id, 'demo.advisory.created', $case->id);
        }

        return response()->json($case, 201);
    }

    public function show(Request $request, int $case)
    {
        $id = $this->allow($request, 'farmer', 'officer');
        $record = $this->row('advisories', $case);
        abort_unless($request->user()->role === 'farmer'
            ? $record->farmer_id === $id
            : (($record->officer_id === $id || $record->status === 'open')
                && PublicCatalog::visibleOwners('farmer')->where('id', $record->farmer_id)->exists()), 403);
        $record->replies = DB::table('advisory_replies')->where('advisory_id', $case)->orderBy('id')->get();

        return response()->json($record);
    }

    public function claim(Request $request, int $case)
    {
        $id = $this->allow($request, 'officer');
        $updated = DB::table('advisories')->where('id', $case)->where('status', 'open')
            ->whereIn('farmer_id', PublicCatalog::visibleOwners('farmer'))
            ->whereNull('officer_id')->update(['officer_id' => $id, 'status' => 'assigned', 'updated_at' => now()]);
        abort_unless($updated === 1, 409);
        if ($request->attributes->has('workspace_owner')) {
            $this->activity($id, 'demo.advisory.claimed', $case);
        }

        return response()->json($this->row('advisories', $case));
    }

    public function reply(Request $request, int $case)
    {
        $id = $this->allow($request, 'officer');
        $data = $request->validate(['message' => 'required|string|max:4000', 'resolve' => 'required|boolean']);

        return DB::transaction(function () use ($case, $id, $data) {
            $record = $this->row('advisories', $case, true);
            abort_unless($record->officer_id === $id, 403);
            abort_if($record->status === 'resolved', 409);
            DB::table('advisory_replies')->insert([
                'advisory_id' => $case, 'officer_id' => $id, 'message' => $data['message'], 'created_at' => now(),
            ]);
            $this->notice($record->farmer_id, 'advisory', $case);
            $this->activity($id, 'advisory.replied', $case);

            return response()->json($this->update('advisories', $case, ['status' => $data['resolve'] ? 'resolved' : 'assigned']));
        });
    }
}
