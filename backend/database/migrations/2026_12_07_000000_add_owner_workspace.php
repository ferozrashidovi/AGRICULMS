<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->boolean('is_owner')->default(false);
            $table->foreignId('demo_owner_id')->nullable()->constrained('users')->restrictOnDelete();
            $table->unique(['demo_owner_id', 'role']);
        });
        Schema::table('activity', function (Blueprint $table) {
            $table->foreignId('owner_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('demo_role')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('activity', function (Blueprint $table) {
            $table->dropConstrainedForeignId('owner_id');
            $table->dropColumn('demo_role');
        });
        Schema::table('users', function (Blueprint $table) {
            $table->dropUnique(['demo_owner_id', 'role']);
            $table->dropConstrainedForeignId('demo_owner_id');
            $table->dropColumn('is_owner');
        });
    }
};
