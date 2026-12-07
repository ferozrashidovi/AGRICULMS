<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->foreignId('member_user_id')->nullable()->constrained('users');
            $table->unique(['member_user_id', 'role']);
        });
        Schema::table('crop_listings', function (Blueprint $table) {
            $table->string('display_name', 80)->nullable();
            $table->date('expires_on')->nullable();
        });
        Schema::create('guest_links', function (Blueprint $table) {
            $table->string('token_hash', 64)->primary();
            $table->string('kind', 20);
            $table->unsignedBigInteger('record_id');
            $table->string('payload_hash', 64);
        });
        Schema::create('product_enquiries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('product_id')->constrained();
            $table->decimal('quantity', 12, 2);
            $table->string('display_name', 80)->nullable();
            $table->text('message')->nullable();
            $table->timestamps();
        });
        Schema::create('buying_requirements', function (Blueprint $table) {
            $table->id();
            $table->foreignId('company_id')->constrained('users');
            $table->string('crop', 100);
            $table->string('district', 80);
            $table->string('unit', 30);
            $table->decimal('quantity', 12, 2);
            $table->date('needed_on');
            $table->timestamps();
        });
        Schema::create('requirement_responses', function (Blueprint $table) {
            $table->id();
            $table->foreignId('requirement_id')->constrained('buying_requirements');
            $table->foreignId('listing_id')->constrained('crop_listings');
            $table->text('message');
            $table->unique(['requirement_id', 'listing_id']);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('requirement_responses');
        Schema::dropIfExists('buying_requirements');
        Schema::dropIfExists('product_enquiries');
        Schema::dropIfExists('guest_links');
        Schema::table('crop_listings', fn (Blueprint $table) => $table->dropColumn(['display_name', 'expires_on']));
        Schema::table('users', function (Blueprint $table) {
            $table->dropUnique(['member_user_id', 'role']);
            $table->dropConstrainedForeignId('member_user_id');
        });
    }
};
