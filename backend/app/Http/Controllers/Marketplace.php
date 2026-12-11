<?php

namespace App\Http\Controllers;

use App\Support\PublicCatalog;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class Marketplace extends Records
{
    private const MEDIA_KEY = "case when is_demo and demo_key in ('power-tiller', 'maize-sheller', 'irrigation-pump',
        'paddy-reaper', 'paddy-thresher', 'fertilizer-compost', 'seeds-vegetable', 'seed-mustard', 'tool-spade', 'tool-watering-can')
        then demo_key end as media_key";

    public function productEnquiries(Request $request)
    {
        $vendor = $this->allow($request, 'vendor');

        return DB::table('product_enquiries')->join('products', 'products.id', '=', 'product_enquiries.product_id')
            ->where('products.vendor_id', $vendor)->latest('product_enquiries.id')
            ->select(['product_enquiries.*', 'products.name as product_name'])->paginate(25);
    }

    private function publishedProducts(): Builder
    {
        return DB::table('products')->where('available', true)
            ->whereIn('vendor_id', PublicCatalog::visibleOwners('vendor'));
    }

    public function publicProducts(Request $request)
    {
        $filters = $request->validate(['q' => 'nullable|string|max:100', 'category' => 'nullable|string|max:80', 'area' => 'nullable|string|max:80']);
        $query = PublicCatalog::publicSamples($this->publishedProducts())
            ->select(['id', 'name', 'name_bn', 'category', 'unit', 'price', 'stock', 'area', 'is_demo'])->selectRaw(self::MEDIA_KEY);
        if ($category = $filters['category'] ?? null) {
            $query->whereIn(DB::raw('lower(trim(category))'), PublicCatalog::normalized([$category, ...(PublicCatalog::CATEGORIES[$category] ?? [])]));
        }
        if ($search = $filters['q'] ?? null) {
            $query->where(fn (Builder $scope) => $scope->where('name', 'ilike', '%'.$search.'%')
                ->orWhere('name_bn', 'ilike', '%'.$search.'%')->orWhere('category', 'ilike', '%'.$search.'%'));
        }
        if ($area = $filters['area'] ?? null) {
            $query->whereIn(DB::raw('lower(trim(area))'), PublicCatalog::normalized(Workspace::districtNames($area)));
        }

        return $query->orderBy('is_demo')->latest('id')->paginate(12)->withQueryString();
    }

    public function publicProduct(int $product)
    {
        return $this->productDetails(PublicCatalog::publicSamples($this->publishedProducts()), $product);
    }

    private function productDetails(Builder $query, int $product)
    {
        $record = $query->select([
            'id', 'name', 'name_bn', 'category', 'unit', 'price', 'stock', 'area', 'is_demo', 'description',
            'description_bn', 'brand_model', 'condition', 'specifications', 'photo',
        ])->selectRaw(self::MEDIA_KEY)->find($product);

        return response()->json($record ?? abort(404));
    }

    public function products(Request $request)
    {
        $id = $this->allow($request, 'farmer', 'vendor');
        $query = DB::table('products')->latest('id');
        $request->user()->role === 'vendor'
            ? $query->where('vendor_id', $id)
            : $query->where('available', true)->whereIn('vendor_id', PublicCatalog::visibleOwners('vendor'));
        if ($request->user()->role === 'vendor' && $request->query('status') === 'low') {
            $query->where('available', true)->where('stock', '<=', 5);
        }
        if ($request->user()->role === 'vendor' && $request->query('status') === 'published') {
            $query->where('available', true);
        }
        if ($search = trim($request->string('q')->limit(100, '')->toString())) {
            $query->where(fn ($q) => $q->where('name', 'ilike', '%'.$search.'%')->orWhere('category', 'ilike', '%'.$search.'%'));
        }

        return $query->paginate(25);
    }

    public function showProduct(Request $request, int $product)
    {
        $id = $this->allow($request, 'farmer', 'vendor');
        if ($request->user()->role === 'vendor') {
            $record = DB::table('products')->where('vendor_id', $id)->find($product);

            return response()->json($record ?? abort(404));
        }

        return $this->productDetails($this->publishedProducts(), $product);
    }

    public function product(Request $request, ?int $product = null)
    {
        $id = $this->allow($request, 'vendor');
        $data = $request->validate([
            'name' => 'required|string|max:160', 'category' => 'required|string|max:80',
            'description' => 'required|string|max:2000', 'unit' => 'required|string|max:30',
            'price' => 'required|numeric|decimal:0,2|min:0.01|max:9999999999.99',
            'stock' => 'required|integer|min:0|max:1000000000', 'available' => 'required|boolean',
            'area' => 'sometimes|nullable|string|max:120',
            'brand_model' => 'sometimes|nullable|string|max:120',
            'condition' => 'sometimes|nullable|in:new,used',
            'specifications' => 'sometimes|nullable|string|max:2000',
            'photo' => PublicCatalog::photoRules(),
        ]);
        if ($product === null) {
            $record = $this->create('products', $data + ['vendor_id' => $id, 'is_demo' => $request->user()->is_demo]);
            if ($request->attributes->has('workspace_owner')) {
                $this->activity($id, 'demo.product.published', $record->id);
            }

            return response()->json($record, 201);
        }

        return DB::transaction(function () use ($product, $id, $data, $request) {
            $record = $this->row('products', $product, true);
            abort_unless($record->vendor_id === $id, 403);
            $expected = $request->validate(['expected_stock' => 'required|integer|min:0'])['expected_stock'];
            abort_unless($record->stock === (int) $expected, 409);

            return response()->json($this->update('products', $product, $data));
        });
    }

    public function orders(Request $request)
    {
        $id = $this->allow($request, 'farmer', 'vendor');

        $query = DB::table('orders')->where($request->user()->role.'_id', $id)
            ->selectRaw('orders.*, (price * quantity)::text AS total');
        $filters = $request->validate(['status' => 'nullable|in:placed,accepted,processing,delivered,cancelled', 'q' => 'nullable|string|max:100']);
        if (! empty($filters['status'])) {
            $query->where('status', $filters['status']);
        }
        if (! empty($filters['q'])) {
            $query->where('product_name', 'ilike', '%'.$filters['q'].'%');
        }

        return $query->latest('id')->paginate(25);
    }

    public function order(Request $request, int $order)
    {
        $id = $this->allow($request, 'farmer', 'vendor');
        $row = $this->row('orders', $order);
        $owner = $request->user()->role.'_id';
        abort_unless($id === $row->$owner, 403);

        $row->total = DB::table('orders')->where('id', $order)->selectRaw('(price * quantity)::text AS total')->value('total');

        return response()->json($row);
    }

    public function place(Request $request)
    {
        $id = $this->allow($request, 'farmer');
        $data = $request->validate([
            'product_id' => 'required|integer|min:1', 'quantity' => 'required|integer|min:1|max:1000000',
            'price' => 'required|numeric|decimal:0,2|min:0.01|max:9999999999.99', 'submission' => 'required|uuid',
        ]);

        return DB::transaction(function () use ($id, $data) {
            DB::table('users')->where('id', $id)->lockForUpdate()->first();
            $existing = DB::table('orders')->where('farmer_id', $id)->where('submission', $data['submission'])->first();
            if ($existing) {
                abort_unless($existing->product_id === (int) $data['product_id']
                    && $existing->quantity === (int) $data['quantity']
                    && (float) $existing->price === (float) $data['price'], 409);

                return response()->json($existing);
            }
            $product = $this->row('products', $data['product_id'], true);
            abort_unless($product->available && $product->stock >= $data['quantity']
                && (float) $product->price === (float) $data['price']
                && PublicCatalog::visibleOwners('vendor')->where('id', $product->vendor_id)->exists(), 409);
            DB::table('products')->where('id', $product->id)->decrement('stock', $data['quantity'], ['updated_at' => now()]);
            $order = $this->create('orders', [
                'farmer_id' => $id, 'vendor_id' => $product->vendor_id, 'product_id' => $product->id,
                'product_name' => $product->name, 'quantity' => $data['quantity'], 'price' => $product->price,
                'unit' => $product->unit, 'submission' => $data['submission'],
            ]);
            $this->activity($id, 'order.placed', $order->id);

            return response()->json($order, 201);
        });
    }

    public function transition(Request $request, int $order)
    {
        $id = $this->allow($request, 'farmer', 'vendor');
        $role = $request->user()->role;
        $status = $request->validate(['status' => 'required|in:accepted,processing,delivered,cancelled'])['status'];

        return DB::transaction(function () use ($order, $id, $role, $status) {
            $row = $this->row('orders', $order, true);
            $owner = $role.'_id';
            abort_unless($id === $row->$owner, 403);
            $next = $role === 'farmer' ? ['placed' => ['cancelled']] : [
                'placed' => ['accepted', 'cancelled'], 'accepted' => ['processing', 'cancelled'],
                'processing' => ['delivered', 'cancelled'],
            ];
            if ($row->status === $status) {
                return response()->json($row);
            }
            abort_unless(in_array($status, $next[$row->status] ?? [], true), 409);
            if ($status === 'cancelled') {
                DB::table('products')->where('id', $row->product_id)->increment('stock', $row->quantity, ['updated_at' => now()]);
            }
            $this->notice($row->farmer_id, 'order', $order);
            $this->activity($id, 'order.'.$status, $order);

            return response()->json($this->update('orders', $order, ['status' => $status]));
        });
    }
}
