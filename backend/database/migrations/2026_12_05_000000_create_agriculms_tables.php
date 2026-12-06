<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('role')->default('farmer')->index();
            $table->string('status')->default('active')->index();
            $table->string('locale', 2)->default('bn');
            $table->boolean('is_demo')->default(false);
        });
        Schema::create('advisories', function (Blueprint $table) {
            $table->id();
            $table->foreignId('farmer_id')->constrained('users');
            $table->foreignId('officer_id')->nullable()->constrained('users');
            $table->string('crop');
            $table->string('area');
            $table->string('title');
            $table->text('description');
            $table->string('status')->default('open');
            $table->boolean('is_demo')->default(false);
            $table->timestamps();
        });
        Schema::create('advisory_replies', function (Blueprint $table) {
            $table->id();
            $table->foreignId('advisory_id')->constrained('advisories');
            $table->foreignId('officer_id')->constrained('users');
            $table->text('message');
            $table->timestamp('created_at');
        });
        Schema::create('products', function (Blueprint $table) {
            $table->id();
            $table->foreignId('vendor_id')->constrained('users');
            foreach (['name', 'category', 'unit'] as $field) {
                $table->string($field);
            }
            $table->text('description');
            $table->decimal('price', 12, 2);
            $table->integer('stock');
            $table->boolean('available')->default(true);
            $table->boolean('is_demo')->default(false);
            $table->timestamps();
        });
        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('farmer_id')->constrained('users');
            $table->foreignId('vendor_id')->constrained('users');
            $table->foreignId('product_id')->constrained('products');
            $table->string('product_name');
            $table->integer('quantity');
            $table->decimal('price', 12, 2);
            $table->string('unit');
            $table->uuid('submission');
            $table->unique(['farmer_id', 'submission']);
            $table->string('status')->default('placed');
            $table->timestamps();
        });
        Schema::create('crop_listings', function (Blueprint $table) {
            $table->id();
            $table->foreignId('farmer_id')->constrained('users');
            foreach (['crop', 'unit', 'district', 'upazila'] as $field) {
                $table->string($field);
            }
            $table->decimal('quantity', 12, 2);
            $table->decimal('price', 12, 2);
            $table->date('available_on');
            $table->string('status')->default('open');
            $table->boolean('is_demo')->default(false);
            $table->timestamps();
        });
        Schema::create('enquiries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('listing_id')->constrained('crop_listings');
            $table->foreignId('company_id')->constrained('users');
            $table->decimal('quantity', 12, 2);
            $table->text('message');
            $table->text('reply')->nullable();
            $table->string('status')->default('pending');
            $table->timestamps();
        });
        Schema::create('market_prices', function (Blueprint $table) {
            $table->id();
            foreach (['product', 'market', 'unit', 'source'] as $field) {
                $table->string($field);
            }
            $table->decimal('price', 12, 2);
            $table->date('observed_on');
            $table->boolean('is_demo')->default(false);
            $table->timestamps();
        });
        Schema::create('notices', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained('users');
            $table->string('kind');
            $table->unsignedBigInteger('record_id');
            $table->timestamp('read_at')->nullable();
            $table->timestamp('created_at');
        });
        Schema::create('activity', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained('users');
            $table->string('action');
            $table->unsignedBigInteger('record_id');
            $table->timestamp('created_at');
        });
    }

    public function down(): void
    {
        foreach (['activity', 'notices', 'market_prices', 'enquiries', 'crop_listings', 'orders', 'products', 'advisory_replies', 'advisories'] as $table) {
            Schema::dropIfExists($table);
        }
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn(['role', 'status', 'locale', 'is_demo']));
    }
};
