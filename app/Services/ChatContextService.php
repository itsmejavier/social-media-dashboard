<?php

namespace App\Services;

use App\Support\SocialMediaFilters;
use Illuminate\Support\Facades\DB;

class ChatContextService
{
    private const BREAKDOWNS = [
        'primary_platform' => 'primary_platform',
        'academic_level' => 'academic_level',
        'gender' => 'gender',
        'age_group' => 'age_group',
        'device_type' => 'device_type',
        'daily_usage_category' => 'daily_usage_category',
        'late_night_usage' => 'late_night_usage',
        'overall_impact' => 'overall_impact',
    ];

    public function build(array $filters): array
    {
        $filtered = SocialMediaFilters::apply(DB::table('social_media_records'), $filters);
        $summary = (clone $filtered)->selectRaw(<<<'SQL'
            count(*) AS records,
            avg(daily_usage_hours) AS usage_mean,
            percentile_cont(0.5) WITHIN GROUP (ORDER BY daily_usage_hours) AS usage_median,
            count(daily_usage_hours) AS usage_n,
            avg(sleep_duration_hours) AS sleep_mean,
            count(sleep_duration_hours) AS sleep_n,
            avg(mental_health_index) AS mhi_mean,
            count(mental_health_index) AS mhi_n,
            avg(perceived_stress_score) AS stress_mean,
            count(perceived_stress_score) AS stress_n,
            avg(academic_performance_gpa) AS gpa_mean,
            count(academic_performance_gpa) AS gpa_n,
            count(*) FILTER (WHERE overall_impact = 'Beneficial') AS beneficial,
            count(*) FILTER (WHERE overall_impact = 'Neutral') AS neutral,
            count(*) FILTER (WHERE overall_impact = 'Negative') AS negative
        SQL)->first();

        $records = (int) $summary->records;
        $number = static fn ($value): ?float => $value === null ? null : round((float) $value, 2);
        $stat = static fn ($mean, $valid): array => [
            'mean' => $number($mean),
            'n_valid' => (int) $valid,
            'n_missing' => $records - (int) $valid,
        ];
        $percent = static fn ($count): ?float => $records > 0 ? round(100 * (int) $count / $records, 2) : null;
        $impactCounts = [
            'Beneficial' => (int) $summary->beneficial,
            'Neutral' => (int) $summary->neutral,
            'Negative' => (int) $summary->negative,
        ];

        $breakdowns = [];
        foreach (self::BREAKDOWNS as $name => $column) {
            $groups = (clone $filtered)
                ->whereNotNull($column)
                ->select($column)
                ->selectRaw('count(*) AS records')
                ->groupBy($column)
                ->orderBy($column)
                ->get();

            $breakdowns[$name] = $groups->map(function ($group) use ($name, $column, $records, $percent): array {
                $rawValue = $group->{$column};
                $value = $name === 'late_night_usage'
                    ? (filter_var($rawValue, FILTER_VALIDATE_BOOLEAN) ? 'true' : 'false')
                    : (string) $rawValue;
                $count = (int) $group->records;

                return [
                    'value' => $value,
                    'label' => $name === 'late_night_usage'
                        ? ($value === 'true' ? 'Yes' : 'No')
                        : $value,
                    'records' => $count,
                    'share_percent' => $records > 0 ? $percent($count) : null,
                    'small_sample' => $count < 30,
                ];
            })->all();
        }

        $comparisonStats = [
            'sleep_duration' => 'sleep_duration_hours',
            'stress' => 'perceived_stress_score',
            'gpa' => 'academic_performance_gpa',
            'mental_health' => 'mental_health_index',
        ];
        $comparisons = [];
        foreach ([
            'by_daily_usage_category' => 'daily_usage_category',
            'by_late_night_usage' => 'late_night_usage',
            'by_primary_platform' => 'primary_platform',
        ] as $comparisonName => $groupColumn) {
            $select = [
                'count(*) AS n_group',
                'count(overall_impact) AS overall_impact_n',
                "count(*) FILTER (WHERE overall_impact = 'Beneficial') AS impact_beneficial",
                "count(*) FILTER (WHERE overall_impact = 'Neutral') AS impact_neutral",
                "count(*) FILTER (WHERE overall_impact = 'Negative') AS impact_negative",
            ];
            foreach ($comparisonStats as $metric => $column) {
                $select[] = "avg({$column}) AS {$metric}_mean";
                $select[] = "count({$column}) AS {$metric}_n";
            }

            $rows = (clone $filtered)
                ->whereNotNull($groupColumn)
                ->select($groupColumn)
                ->selectRaw(implode(",\n", $select))
                ->groupBy($groupColumn)
                ->orderBy($groupColumn)
                ->get();

            $comparisons[$comparisonName] = $rows->map(function ($row) use ($groupColumn, $comparisonName, $comparisonStats): array {
                $groupSize = (int) $row->n_group;
                $rawValue = $row->{$groupColumn};
                $value = $comparisonName === 'by_late_night_usage'
                    ? (filter_var($rawValue, FILTER_VALIDATE_BOOLEAN) ? 'true' : 'false')
                    : (string) $rawValue;
                $metrics = [];

                foreach ($comparisonStats as $metric => $column) {
                    $valid = (int) $row->{$metric.'_n'};
                    $metrics[$metric] = [
                        'mean' => $row->{$metric.'_mean'} === null ? null : round((float) $row->{$metric.'_mean'}, 2),
                        'n_valid' => $valid,
                        'n_missing' => $groupSize - $valid,
                        'small_sample' => $valid < 30,
                    ];
                }

                $result = [
                    'value' => $value,
                    'label' => $comparisonName === 'by_late_night_usage'
                        ? ($value === 'true' ? 'Yes' : 'No')
                        : $value,
                    'n_group' => $groupSize,
                    'small_sample' => $groupSize < 30,
                    'metrics' => $metrics,
                ];

                if (in_array($comparisonName, ['by_daily_usage_category', 'by_primary_platform'], true)) {
                    $impactN = (int) $row->overall_impact_n;
                    $impactCounts = [
                        'Beneficial' => (int) $row->impact_beneficial,
                        'Neutral' => (int) $row->impact_neutral,
                        'Negative' => (int) $row->impact_negative,
                    ];

                    $result['overall_impact'] = [
                        'n_valid' => $impactN,
                        'n_missing' => $groupSize - $impactN,
                        'counts' => $impactCounts,
                        'small_sample' => $impactN < 30,
                        'share_percent' => array_map(
                            static fn (int $count): ?float => $impactN > 0 ? round(100 * $count / $impactN, 2) : null,
                            $impactCounts,
                        ),
                    ];
                }

                return $result;
            })->all();
        }

        return [
            'record_count' => $records,
            'applied_filters' => $filters,
            'evidence_scope' => 'Observational survey data describes group differences and associations; it cannot establish cause and effect.',
            'kpi' => [
                'daily_usage' => $stat($summary->usage_mean, $summary->usage_n)
                    + ['median' => $number($summary->usage_median)],
                'sleep_duration' => $stat($summary->sleep_mean, $summary->sleep_n),
                'mental_health' => $stat($summary->mhi_mean, $summary->mhi_n),
                'stress' => $stat($summary->stress_mean, $summary->stress_n),
                'gpa' => $stat($summary->gpa_mean, $summary->gpa_n),
                'impact_counts' => $impactCounts,
                'impact_share_percent' => [
                    'Beneficial' => $percent($summary->beneficial),
                    'Neutral' => $percent($summary->neutral),
                    'Negative' => $percent($summary->negative),
                ],
            ],
            'breakdowns' => $breakdowns,
            'comparisons' => $comparisons,
        ];
    }
}
