<?php

namespace App\Support;

use Closure;
use Illuminate\Database\Query\Builder;
use Illuminate\Support\Facades\DB;

class PublicCatalog
{
    public const CROPS = [
        'aman-paddy' => ['Aman paddy', 'আমন ধান'],
        'wheat' => ['Wheat', 'গম'],
        'barley' => ['Barley', 'যব'],
        'onion' => ['Onion', 'পেঁয়াজ', 'পেঁয়াজ'],
        'garlic' => ['Garlic', 'রসুন'],
        'potato' => ['Potato', 'আলু'],
        'red-lentils' => ['Red lentils', 'মসুর ডাল', 'Lentils'],
    ];

    public const UNITS = [
        'kg' => ['kg', 'কেজি', 'kilogram'],
        'tonne' => ['tonne', 'টন', 'ton'],
        'piece' => ['piece', 'পিস', 'টি'],
        'unit' => ['unit', 'একক', 'টি'],
    ];

    public const CATEGORIES = [
        'machinery' => ['Machinery', 'কৃষিযন্ত্র'],
        'tools' => ['Tools', 'সরঞ্জাম'],
        'seeds' => ['Seeds', 'বীজ'],
        'fertilizer' => ['Fertilizer', 'সার'],
        'other' => ['Other', 'অন্যান্য'],
    ];

    public static function visibleOwners(string $role): Builder
    {
        $owner = request()->attributes->get('workspace_owner');

        return DB::table('users')->where('role', $role)->where('status', 'active')
            ->where(fn (Builder $account) => $account->whereNull('member_user_id')->orWhereIn('member_user_id', DB::table('users')->where('status', 'active')->select('id')))
            ->where(function (Builder $query) use ($owner) {
                if ($owner) {
                    $query->where('demo_owner_id', $owner->id)->orWhere('approval_demo_owner_id', $owner->id);
                } else {
                    $query->whereNull('demo_owner_id')->whereNull('approval_demo_owner_id');
                }
            })->select('id');
    }

    public static function publicSamples(Builder $query): Builder
    {
        return $query->where(fn (Builder $scope) => $scope->where('is_demo', false)->orWhereNotNull('demo_key'));
    }

    public static function cropGroup(string $field): array
    {
        $parts = [];
        $bindings = [];
        foreach (self::CROPS as $key => $names) {
            $aliases = self::normalized([$key, ...$names]);
            $parts[] = 'WHEN lower(trim('.$field.')) IN ('.implode(',', array_fill(0, count($aliases), '?')).') THEN ?';
            array_push($bindings, ...[...$aliases, $key]);
        }

        return ['CASE '.implode(' ', $parts).' ELSE lower(trim('.$field.')) END', $bindings];
    }

    public static function normalized(array $names): array
    {
        return array_values(array_unique(array_map(fn ($name) => mb_strtolower(trim($name)), $names)));
    }

    public static function photoRules(): array
    {
        return ['sometimes', 'nullable', 'string', 'max:349560', function (string $field, mixed $value, Closure $fail): void {
            if (! is_string($value) || ! preg_match('~^data:(image/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$~D', $value, $parts)) {
                $fail(__('validation.image', ['attribute' => $field]));

                return;
            }
            $bytes = base64_decode($parts[2], true);
            $image = $bytes !== false && strlen($bytes) <= 262144 ? @getimagesizefromstring($bytes) : false;
            if (! $image || $image['mime'] !== $parts[1] || max($image[0], $image[1]) > 4096) {
                $fail(__('validation.image', ['attribute' => $field]));
            }
        }];
    }
}
