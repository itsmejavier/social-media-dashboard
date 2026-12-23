<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\SocialMediaFilters;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class FilterOptionsController extends Controller
{
    private const DAILY_USAGE_ORDER = ['<3 hours', '3-<5 hours', '5-<7 hours', '7-<10 hours', '10+ hours'];
    private const LABELS = [
        'platform' => 'Primary Platform',
        'academic_level' => 'Academic Level',
        'gender' => 'Gender',
        'device_type' => 'Device Type',
        'age_group' => 'Age Group',
        'daily_usage_category' => 'Daily Usage Category',
        'late_night_usage' => 'Late Night Usage',
    ];

    public function __invoke(): JsonResponse
    {
        $filters = [];
        foreach (SocialMediaFilters::definitions() as $name => $column) {
            $values = DB::table('social_media_records')
                ->whereNotNull($column)
                ->distinct()
                ->pluck($column)
                ->all();
            $options = [];

            foreach ($values as $rawValue) {
                if ($name === 'late_night_usage') {
                    $value = filter_var($rawValue, FILTER_VALIDATE_BOOLEAN) ? 'true' : 'false';
                    $label = $value === 'true' ? 'True' : 'False';
                } else {
                    $value = (string) $rawValue;
                    $label = $value;
                }

                $options[] = ['value' => $value, 'label' => $label];
            }

            if ($name === 'daily_usage_category') {
                $order = array_flip(self::DAILY_USAGE_ORDER);
                usort($options, static fn (array $left, array $right): int =>
                    ($order[$left['value']] ?? PHP_INT_MAX) <=> ($order[$right['value']] ?? PHP_INT_MAX)
                    ?: strcmp($left['label'], $right['label'])
                );
            } else {
                usort($options, static fn (array $left, array $right): int => strcmp($left['label'], $right['label']));
            }
            $filters[] = [
                'name' => $name,
                'label' => self::LABELS[$name],
                'options' => $options,
            ];
        }

        return response()->json(['filters' => $filters]);
    }
}
