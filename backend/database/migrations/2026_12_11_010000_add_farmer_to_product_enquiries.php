<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('product_enquiries', function (Blueprint $table) {
            $table->foreignId('farmer_id')->nullable()->index()->constrained('users');
            $table->boolean('is_demo')->default(false);
            $table->string('demo_key')->nullable();
            $table->unique(['farmer_id', 'demo_key']);
        });
    }

    public function down(): void
    {
        Schema::table('product_enquiries', function (Blueprint $table) {
            $table->dropUnique(['farmer_id', 'demo_key']);
            $table->dropIndex(['farmer_id']);
            $table->dropConstrainedForeignId('farmer_id');
            $table->dropColumn(['is_demo', 'demo_key']);
        });
    }
};
