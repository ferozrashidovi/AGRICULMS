<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('advisory_audio', function (Blueprint $table) {
            $table->foreignId('advisory_id')->primary()->constrained('advisories')->cascadeOnDelete();
            $table->string('mime', 40);
            $table->unsignedInteger('bytes');
            $table->text('payload');
        });
        Schema::create('consultation_hours', function (Blueprint $table) {
            $table->foreignId('officer_id')->primary()->constrained('users')->cascadeOnDelete();
            $table->json('periods');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('advisory_audio');
        Schema::dropIfExists('consultation_hours');
    }
};
