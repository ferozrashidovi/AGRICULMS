<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', fn (Blueprint $table) => $table->foreignId('approval_demo_owner_id')->nullable()->constrained('users'));
        Schema::table('market_prices', function (Blueprint $table) {
            $table->string('review_status')->default('published')->index();
            $table->foreignId('review_demo_owner_id')->nullable()->constrained('users');
        });
    }

    public function down(): void
    {
        Schema::table('market_prices', function (Blueprint $table) {
            $table->dropConstrainedForeignId('review_demo_owner_id');
            $table->dropColumn('review_status');
        });
        Schema::table('users', fn (Blueprint $table) => $table->dropConstrainedForeignId('approval_demo_owner_id'));
    }
};
