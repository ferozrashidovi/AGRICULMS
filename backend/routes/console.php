<?php

use App\Http\Controllers\OwnerCenter;
use App\Models\User;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;

Artisan::command('agriculms:admin-demo', function (): int {
    $controller = app(OwnerCenter::class);
    User::query()->where('is_owner', true)->where('role', 'admin')->where('status', 'active')
        ->each(fn (User $owner) => $controller->seedAdminDemo($owner));
    $this->info('Owner demo scenarios prepared.');

    return 0;
})->purpose('Prepare labeled owner demo requests and activity without resetting prior decisions');

Artisan::command('agriculms:migrate', function (): int {
    $database = DB::connection();
    $database->statement("SET lock_timeout = '30s'");

    try {
        $database->select('select pg_advisory_lock(?, ?)', [0x41475249, 1], false);

        try {
            return $this->call('migrate', ['--force' => true, '--no-interaction' => true]);
        } finally {
            $database->select('select pg_advisory_unlock(?, ?)', [0x41475249, 1], false);
        }
    } finally {
        $database->statement('RESET lock_timeout');
    }
})->purpose('Apply pending PostgreSQL migrations with a deployment lock');

Artisan::command('agriculms:admin {email}', function (): int {
    if (! app()->environment(['local', 'production'])) {
        $this->error('Create administrator accounts in the local or production environment.');

        return 1;
    }
    $email = strtolower($this->argument('email'));
    $password = $this->secret('New administrator password (12–72 characters)', fallback: false);
    $data = Validator::make(compact('email', 'password'), [
        'email' => 'required|email|max:254|unique:users',
        'password' => 'required|string|min:12|max:72',
    ])->validate();
    (new User)->forceFill($data + ['name' => 'Administrator', 'role' => 'admin', 'status' => 'active'])->save();
    $this->info('Administrator created.');

    return 0;
});

Artisan::command('agriculms:owner {email}', function (): int {
    $email = strtolower(trim($this->argument('email')));
    Validator::make(['email' => $email], ['email' => 'required|email|max:254'])->validate();
    $existing = User::query()->where('email', $email)->first();
    $previousHash = $existing?->password;
    if ($existing && ($existing->is_demo || ! Hash::check(
        (string) $this->secret('Current AGRICULMS password', fallback: false), $previousHash
    ))) {
        $this->error('Account ownership could not be verified.');

        return 1;
    }
    $password = $this->secret('New AGRICULMS password (12–72 characters)', fallback: false);
    $confirmation = $this->secret('Confirm new AGRICULMS password', fallback: false);
    Validator::make(['password' => $password, 'password_confirmation' => $confirmation], [
        'password' => 'required|string|min:12|max:72|confirmed',
    ])->validate();
    DB::transaction(function () use ($email, $previousHash, $password) {
        $owner = User::query()->where('email', $email)->lockForUpdate()->first();
        if ($owner?->password !== $previousHash) {
            throw new RuntimeException('The account changed. Run the command again.');
        }
        $owner ??= new User(['name' => 'AGRICULMS Owner', 'email' => $email]);
        $owner->forceFill([
            'password' => $password, 'role' => 'admin', 'status' => 'active',
            'is_owner' => true, 'remember_token' => Str::random(60),
        ])->save();
        DB::table('sessions')->where('user_id', $owner->id)->delete();
    });
    $this->info('Owner access provisioned.');

    return 0;
});

Artisan::command('agriculms:demo', function (): int {
    if (! app()->environment(['local', 'demo']) || ! in_array(DB::connection()->getDatabaseName(), ['agriculms_demo', 'agriculms_demo_verify'], true)) {
        $this->error('Use the local agriculms_demo or disposable agriculms_demo_verify database.');

        return 1;
    }
    $password = config('demo.password') ?: $this->secret('Demo password (12–72 characters)');
    Validator::make(compact('password'), ['password' => 'required|string|min:12|max:72'])->validate();
    DB::transaction(function () use ($password) {
        $names = ['farmer' => 'নারায়ণগঞ্জের কৃষক', 'officer' => 'কৃষি কর্মকর্তা', 'vendor' => 'কৃষি সরবরাহকারী', 'company' => 'ফসল ক্রয়কারী', 'admin' => 'ডেমো প্রশাসক'];
        foreach ($names as $role => $name) {
            $user = User::firstOrNew(['email' => "$role@agriculms.test"]);
            if ($user->exists && ! $user->is_demo) {
                throw new RuntimeException('Demo account address already in use.');
            }
            $user->forceFill(compact('name', 'role', 'password') + ['status' => 'active', 'is_demo' => true])->save();
        }
        $farmer = User::where('email', 'farmer@agriculms.test')->value('id');
        $vendor = User::where('email', 'vendor@agriculms.test')->value('id');
        $seed = function (string $table, array $identity, array $data): void {
            if (! DB::table($table)->where($identity)->exists()) {
                DB::table($table)->insert($identity + $data + ['created_at' => now(), 'updated_at' => now()]);
            }
        };
        $seed('advisories', ['farmer_id' => $farmer, 'title' => 'আমার আমন ধানের পাতা হলুদ হয়ে যাচ্ছে।', 'is_demo' => true], [
            'crop' => 'আমন ধান', 'area' => 'নারায়ণগঞ্জ', 'description' => 'ডেমো আবেদন। কয়েক দিন ধরে কিছু গাছের পাতা হলুদ দেখা যাচ্ছে।',
        ]);
        $seed('products', ['vendor_id' => $vendor, 'name' => 'বাগানের হাত কোদাল', 'is_demo' => true], [
            'category' => 'যন্ত্রপাতি', 'description' => 'ডেমো কৃষি উপকরণ', 'unit' => 'টি', 'price' => 180, 'stock' => 15,
        ]);
        $seed('crop_listings', ['farmer_id' => $farmer, 'crop' => 'লাউ', 'is_demo' => true], [
            'unit' => 'কেজি', 'district' => 'নারায়ণগঞ্জ', 'upazila' => 'সোনারগাঁ', 'quantity' => 50, 'price' => 36,
            'available_on' => '2026-12-15',
        ]);
        $seed('market_prices', ['product' => 'লাউ', 'market' => 'নারায়ণগঞ্জ (ডেমো)', 'is_demo' => true], [
            'unit' => 'কেজি', 'price' => 40, 'observed_on' => '2026-12-01', 'source' => 'নমুনা তথ্য',
        ]);
    });
    $this->info('Demo accounts and sample records are ready.');

    return 0;
});
