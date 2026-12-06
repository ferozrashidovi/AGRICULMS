<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('market_prices', function (Blueprint $table) {
            $table->string('demo_key')->nullable()->unique();
        });
        Schema::table('crop_listings', function (Blueprint $table) {
            $table->string('demo_key')->nullable()->unique();
            $table->string('crop_key', 40)->nullable()->index();
            $table->string('variety', 100)->nullable();
            $table->text('description')->nullable();
            $table->string('location_detail', 200)->nullable();
            $table->decimal('local_price', 12, 2)->nullable();
            $table->text('photo')->nullable();
        });
        Schema::table('products', function (Blueprint $table) {
            $table->string('demo_key')->nullable()->unique();
            $table->string('name_bn', 160)->nullable();
            $table->text('description_bn')->nullable();
            $table->string('area', 120)->nullable();
            $table->string('brand_model', 120)->nullable();
            $table->string('condition', 12)->nullable();
            $table->text('specifications')->nullable();
            $table->text('photo')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('market_prices', fn (Blueprint $table) => $table->dropColumn('demo_key'));
        Schema::table('crop_listings', fn (Blueprint $table) => $table->dropColumn([
            'demo_key', 'crop_key', 'variety', 'description', 'location_detail', 'local_price', 'photo',
        ]));
        Schema::table('products', fn (Blueprint $table) => $table->dropColumn([
            'demo_key', 'name_bn', 'description_bn', 'area', 'brand_model', 'condition', 'specifications', 'photo',
        ]));
    }
};
