<?php

namespace App\Console\Commands;

use App\Models\User;
use App\Support\PublicCatalog;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use RuntimeException;

class ImportPublicDemo extends Command
{
    protected $signature = 'agriculms:public-demo';

    protected $description = 'Import the labeled public market prices, crops and machinery samples';

    public function handle(): int
    {
        $count = DB::transaction(function (): int {
            DB::select('select pg_advisory_xact_lock(?, ?)', [0x41475249, 2], false);
            $date = '2026-12-06';
            $created = 0;
            $farmer = $this->owner('farmer');
            $vendor = $this->owner('vendor');
            $crops = array_keys(PublicCatalog::CROPS);
            $prices = [
                'dhaka' => [36, 49, 61, 77, 172, 34, 122],
                'narayanganj' => [34, 46, 58, 72, 165, 32, 115],
                'bogura' => [31, 43, 54, 66, 151, 28, 109],
                'rajshahi' => [32, 42, 53, 62, 147, 29, 107],
                'rangpur' => [30, 41, 52, 65, 149, 27, 108],
                'khulna' => [33, 45, 56, 68, 158, 31, 113],
                'barishal' => [34, 47, 57, 73, 160, 33, 117],
                'sylhet' => [37, 50, 63, 79, 175, 36, 125],
                'chattogram' => [36, 48, 60, 76, 169, 35, 121],
                'mymensingh' => [32, 44, 55, 69, 155, 30, 111],
            ];
            foreach ($prices as $area => $values) {
                foreach ($crops as $index => $crop) {
                    $created += $this->insert('market_prices', $area.'-'.$crop, [
                        'area' => $area, 'product' => PublicCatalog::CROPS[$crop][0], 'market' => ucfirst($area),
                        'unit' => 'kg', 'price' => $values[$index], 'observed_on' => $date, 'source' => 'AGRICULMS demo dataset',
                    ]);
                }
            }
            foreach ([
                ['barley', 'Rajshahi', 'Paba', 100, 55],
                ['potato', 'Bogura', 'Shibganj', 300, 28],
                ['wheat', 'Rangpur', 'Mithapukur', 180, 42],
                ['garlic', 'Chattogram', 'Raozan', 120, 145],
                ['onion', 'Khulna', 'Dumuria', 250, 64],
                ['aman-paddy', 'Narayanganj', 'Sonargaon', 500, 33],
            ] as [$crop, $district, $upazila, $quantity, $price]) {
                $created += $this->insert('crop_listings', $crop, [
                    'farmer_id' => $farmer, 'crop_key' => $crop, 'crop' => PublicCatalog::CROPS[$crop][0],
                    'district' => $district, 'upazila' => $upazila, 'quantity' => $quantity, 'price' => $price,
                    'unit' => 'kg', 'available_on' => $date, 'status' => 'open',
                ]);
            }
            foreach ([
                ['aman-paddy', 'Bogura', 'Shibganj', 140, 37, 'kg'],
                ['onion', 'Rajshahi', 'Paba', 250, 58, 'kg'],
                ['garlic', 'Narayanganj', 'Sonargaon', 60, 151, 'kg'],
                ['aman-paddy', 'Rangpur', 'Mithapukur', 2, 35000, 'tonne'],
                ['onion', 'Barishal', 'Babuganj', 150, 68, 'kg'],
                ['garlic', 'Khulna', 'Dumuria', 80, 148, 'kg'],
            ] as [$crop, $district, $upazila, $quantity, $price, $unit]) {
                $created += $this->insert('crop_listings', $crop.'-'.strtolower($district), [
                    'farmer_id' => $farmer, 'crop_key' => $crop, 'crop' => PublicCatalog::CROPS[$crop][0],
                    'district' => $district, 'upazila' => $upazila, 'quantity' => $quantity, 'price' => $price,
                    'unit' => $unit, 'available_on' => $date, 'status' => 'open',
                ]);
            }
            foreach ([
                ['maize-sheller', 'Maize sheller', 'ভুট্টা মাড়াই যন্ত্র', 42000, 2, 'bogura', 'Separates maize kernels from the cob.', 'ভুট্টার মোচা থেকে দানা আলাদা করার যন্ত্র।'],
                ['irrigation-pump', 'Irrigation pump', 'সেচ পাম্প', 18500, 5, 'khulna', 'Moves water for field irrigation.', 'জমিতে সেচের পানি সরবরাহের জন্য ব্যবহৃত পাম্প।'],
                ['paddy-reaper', 'Paddy reaper', 'ধান কাটার রিপার', 95000, 2, 'chattogram', 'Cuts paddy in the field at harvest.', 'ফসল তোলার সময় জমির ধান কাটার যন্ত্র।'],
                ['paddy-thresher', 'Paddy thresher', 'ধান মাড়াই যন্ত্র', 68000, 3, 'rajshahi', 'Separates paddy grain from harvested stalks.', 'কাটা ধানের শিষ থেকে ধান আলাদা করার যন্ত্র।'],
                ['power-tiller', 'Power tiller', 'পাওয়ার টিলার', 135000, 4, 'narayanganj', 'Prepares soil for cultivation.', 'চাষের জন্য জমির মাটি প্রস্তুত করার যন্ত্র।'],
            ] as [$key, $name, $nameBn, $price, $stock, $area, $description, $descriptionBn]) {
                $created += $this->insert('products', $key, [
                    'vendor_id' => $vendor, 'name' => $name, 'name_bn' => $nameBn, 'category' => 'machinery',
                    'description' => $description, 'description_bn' => $descriptionBn, 'unit' => 'unit',
                    'price' => $price, 'stock' => $stock, 'area' => $area, 'available' => true,
                ]);
            }
            DB::table('products')->where('demo_key', 'paddy-reaper')->where('is_demo', true)
                ->where('name_bn', 'ধান কাটার যন্ত্র')->update(['name_bn' => 'ধান কাটার রিপার']);

            foreach ([
                ['fertilizer-compost', 'Bagged compost', 'প্যাকেটজাত কম্পোস্ট', 'fertilizer', 25, 30],
                ['seeds-vegetable', 'Vegetable seed packet', 'সবজির বীজের প্যাকেট', 'seeds', 60, 20],
                ['seed-mustard', 'Mustard seed packet', 'সরিষার বীজের প্যাকেট', 'seeds', 45, 18],
                ['tool-spade', 'Garden spade', 'বাগানের কোদাল', 'tools', 380, 7],
                ['tool-watering-can', 'Watering can', 'পানি দেওয়ার ঝাঁঝরি', 'tools', 260, 11],
            ] as [$key, $name, $nameBn, $category, $price, $stock]) {
                $created += $this->insert('products', $key, [
                    'vendor_id' => $vendor, 'name' => $name, 'name_bn' => $nameBn, 'category' => $category,
                    'description' => 'Sample listing for the farm supplies catalogue.',
                    'description_bn' => 'কৃষি উপকরণের ক্যাটালগের নমুনা বিজ্ঞাপন।',
                    'unit' => $category === 'fertilizer' ? 'kg' : 'piece', 'price' => $price, 'stock' => $stock,
                    'area' => 'narayanganj', 'available' => true,
                ]);
            }

            return $created;
        });

        $this->info("Created {$count} labeled public demo records.");

        return self::SUCCESS;
    }

    private function owner(string $role): int
    {
        $user = User::firstOrNew(['email' => "public-demo-{$role}@agriculms.invalid"]);
        if ($user->exists) {
            if (! $user->is_demo || $user->role !== $role) {
                throw new RuntimeException('Reserved public demo account address is already in use.');
            }
        } else {
            $user->forceFill([
                'name' => 'AGRICULMS public demo '.$role, 'role' => $role,
                'password' => Str::random(64), 'status' => 'active', 'is_demo' => true,
            ])->save();
        }

        return $user->id;
    }

    private function insert(string $table, string $key, array $data): int
    {
        return DB::table($table)->insertOrIgnore($data + [
            'demo_key' => $key, 'is_demo' => true, 'created_at' => now(), 'updated_at' => now(),
        ]);
    }
}
