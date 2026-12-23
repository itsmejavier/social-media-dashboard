<?php

namespace App\Support;

use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Validator;

final class SocialMediaFilters
{
    private const FILTERS = [
        'platform' => 'primary_platform',
        'academic_level' => 'academic_level',
        'gender' => 'gender',
        'device_type' => 'device_type',
        'age_group' => 'age_group',
        'daily_usage_category' => 'daily_usage_category',
        'late_night_usage' => 'late_night_usage',
    ];

    public static function definitions(): array
    {
        return self::FILTERS;
    }

    public static function validate(Request $request): array|JsonResponse
    {
        $unknown = array_diff(array_keys($request->query()), array_keys(self::FILTERS));
        if ($unknown) {
            return response()->json([
                'message' => 'Filter tidak dikenal: '.implode(', ', $unknown),
            ], 422);
        }

        $rules = [];
        foreach (self::FILTERS as $parameter => $column) {
            $rules[$parameter] = ['sometimes', 'array'];
            $rules["{$parameter}.*"] = $parameter === 'late_night_usage'
                ? ['in:true,false']
                : ['string', "exists:social_media_records,{$column}"];
        }

        $validator = Validator::make($request->query(), $rules);
        if ($validator->fails()) {
            return response()->json(['errors' => $validator->errors()], 422);
        }

        return $validator->validated();
    }

    public static function apply(Builder $query, array $filters): Builder
    {
        foreach (self::FILTERS as $parameter => $column) {
            if (empty($filters[$parameter])) {
                continue;
            }

            $values = $filters[$parameter];
            if ($parameter === 'late_night_usage') {
                $values = array_map(static fn ($value) => $value === 'true', $values);
            }

            $query->whereIn($column, $values);
        }

        return $query;
    }

    public static function conditionName(array $filters): string
    {
        $canonical = [];
        foreach ($filters as $parameter => $values) {
            if ($values === []) {
                continue;
            }
            $values = array_values($values);
            sort($values, SORT_STRING);
            $canonical[$parameter] = $values;
        }
        if ($canonical === []) {
            return 'full';
        }
        ksort($canonical);

        $tiktokAge = [
            'age_group' => ['18-20'],
            'platform' => ['TikTok'],
        ];

        return $canonical === $tiktokAge ? 'tiktok_age_18_20' : 'filtered';
    }
}
