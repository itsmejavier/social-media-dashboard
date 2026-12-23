<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\SocialMediaChartCatalog;
use App\Support\SocialMediaFilters;
use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;

class ChartController extends Controller
{
    private const GENDER_ORDER = ['Female', 'Male', 'Non-Binary', 'Prefer not to say'];
    private const DEVICE_ORDER = ['Smartphone', 'Tablet', 'Laptop/PC'];
    private const SMALL_N_THRESHOLD = 30;
    private const CORRELATION_FIELDS = [
        ['Age', 'age'],
        ['Daily Usage (hours)', 'daily_usage_hours'],
        ['Weekend Extra Hours', 'weekend_extra_hours'],
        ['Sleep Duration (hours)', 'sleep_duration_hours'],
        ['Sleep Quality Score', 'sleep_quality_score'],
        ['Perceived Stress Score', 'perceived_stress_score'],
        ['Mental Health Index', 'mental_health_index'],
        ['Academic Performance (GPA)', 'academic_performance_gpa'],
    ];
    private const USAGE_ORDER = ['<3 hours', '3-<5 hours', '5-<7 hours', '7-<10 hours', '10+ hours'];
    private const LATE_NIGHT_ORDER = ['No', 'Yes'];
    private const COMPARISON_ORDER = ['Never', 'Rarely', 'Sometimes', 'Frequently', 'Always'];
    private const OUTCOME_ORDER = [
        ['Sleep_Duration_Hours', 'Sleep Duration (hours)'],
        ['Mental_Health_Index', 'Mental Health Index'],
        ['Perceived_Stress_Score', 'Perceived Stress Score'],
        ['Academic_Performance_GPA', 'Academic Performance (GPA)'],
    ];
    private const SLEEP_QUALITY_ORDER = ['Very Poor', 'Poor', 'Neutral', 'Good', 'Excellent'];
    private const INTEGER_FIELDS = ['Age', 'Sleep_Quality_Score', 'Mental_Health_Index'];
    private const FLOAT_FIELDS = [
        'Daily_Usage_Hours',
        'Weekend_Extra_Hours',
        'Sleep_Duration_Hours',
        'Perceived_Stress_Score',
        'Academic_Performance_GPA',
    ];

    public function show(Request $request, string $name, SocialMediaChartCatalog $catalog): JsonResponse
    {
        $chart = $catalog->findChart($name);
        if ($chart === null) {
            return response()->json(['message' => 'Chart tidak ditemukan.'], 404);
        }

        $filters = SocialMediaFilters::validate($request);
        if ($filters instanceof JsonResponse) {
            return $filters;
        }

        $columns = $chart['data_columns'] ?? null;
        if (!is_array($columns) || !array_is_list($columns)) {
            throw new \RuntimeException("data_columns manifest tidak valid untuk chart {$name}.");
        }

        $databaseColumns = array_map(static function (string $column): string {
            $databaseColumn = strtolower($column);
            if (!preg_match('/^[a-z][a-z0-9_]*$/', $databaseColumn)) {
                throw new \RuntimeException("Nama kolom manifest tidak valid: {$column}");
            }

            return $databaseColumn;
        }, $columns);

        $query = SocialMediaFilters::apply(DB::table('social_media_records'), $filters);
        $condition = SocialMediaFilters::conditionName($filters);
        $total = (int) (clone $query)->count();
        if ($name === 'daily_usage_to_gender_and_device') {
            $rows = $this->genderDeviceSummary($query);
        } elseif ($name === 'corr_chart') {
            $rows = $this->correlationSummary($query);
        } else {
            $rows = (clone $query)
                ->orderBy('student_id')
                ->get($databaseColumns)
                ->map(fn (object $row): array => $this->mapRow($row, $columns))
                ->all();
        }

        return response()->json([
            'data' => [
                'chart' => $name,
                'condition' => $condition,
                'data_format' => in_array($name, ['daily_usage_to_gender_and_device', 'corr_chart'], true)
                    ? 'summary'
                    : 'wide',
                'columns' => $columns,
                'rows' => $rows,
            ],
            'meta' => $this->metaFor($name, $query, $condition, $columns, $total),
        ], 200, [], JSON_PRESERVE_ZERO_FRACTION);
    }

    private function mapRow(object $row, array $columns): array
    {
        $mapped = [];
        foreach ($columns as $column) {
            $databaseColumn = strtolower($column);
            $value = $row->{$databaseColumn};
            if ($value !== null) {
                if ($column === 'Late_Night_Usage') {
                    $value = filter_var($value, FILTER_VALIDATE_BOOLEAN);
                } elseif (in_array($column, self::INTEGER_FIELDS, true)) {
                    $value = (int) $value;
                } elseif (in_array($column, self::FLOAT_FIELDS, true)) {
                    $value = (float) $value;
                } else {
                    $value = (string) $value;
                }
            }

            $mapped[$column] = $value;
        }

        return $mapped;
    }

    private function genderDeviceSummary(Builder $query): array
    {
        $grouped = (clone $query)
            ->select(['gender', 'device_type'])
            ->selectRaw('count(daily_usage_hours) as group_n')
            ->selectRaw('avg(daily_usage_hours) as mean_daily_usage_hours')
            ->selectRaw(
                'CASE WHEN count(daily_usage_hours) >= ? THEN avg(daily_usage_hours) - 1.96 * stddev_samp(daily_usage_hours) / sqrt(count(daily_usage_hours)) ELSE NULL END as ci_lower',
                [self::SMALL_N_THRESHOLD]
            )
            ->selectRaw(
                'CASE WHEN count(daily_usage_hours) >= ? THEN avg(daily_usage_hours) + 1.96 * stddev_samp(daily_usage_hours) / sqrt(count(daily_usage_hours)) ELSE NULL END as ci_upper',
                [self::SMALL_N_THRESHOLD]
            )
            ->groupBy('gender', 'device_type')
            ->get()
            ->keyBy(static fn (object $row): string => $row->gender."\0".$row->device_type);

        $rows = [];
        foreach (self::GENDER_ORDER as $gender) {
            foreach (self::DEVICE_ORDER as $device) {
                $summary = $grouped->get($gender."\0".$device);
                $groupN = $summary === null ? 0 : (int) $summary->group_n;
                $rows[] = [
                    'Gender' => $gender,
                    'Device_Type' => $device,
                    'Mean_Daily_Usage_Hours' => $this->finiteFloatOrNull($summary?->mean_daily_usage_hours),
                    'CI_Lower' => $this->finiteFloatOrNull($summary?->ci_lower),
                    'CI_Upper' => $this->finiteFloatOrNull($summary?->ci_upper),
                    'Group_N' => $groupN,
                    'Small_Flag' => $groupN < self::SMALL_N_THRESHOLD ? 'SMALL n (<30)' : '',
                ];
            }
        }

        return $rows;
    }

    private function correlationSummary(Builder $query): array
    {
        $selects = [];
        foreach (self::CORRELATION_FIELDS as $rowIndex => [, $rowColumn]) {
            foreach (self::CORRELATION_FIELDS as $columnIndex => [, $columnColumn]) {
                $selects[] = 'corr("'.$rowColumn.'", "'.$columnColumn.'") as "r_'.$rowIndex.'_'.$columnIndex.'"';
                $selects[] = 'count(*) FILTER (WHERE "'.$rowColumn.'" IS NOT NULL AND "'.$columnColumn.'" IS NOT NULL) as "n_'.$rowIndex.'_'.$columnIndex.'"';
            }
        }

        $aggregate = (clone $query)->selectRaw(implode(', ', $selects))->first();
        $rows = [];
        foreach (self::CORRELATION_FIELDS as $columnIndex => [$columnLabel]) {
            foreach (self::CORRELATION_FIELDS as $rowIndex => [$rowLabel]) {
                $correlation = $this->finiteFloatOrNull($aggregate?->{'r_'.$rowIndex.'_'.$columnIndex});
                $pairwiseN = (int) ($aggregate?->{'n_'.$rowIndex.'_'.$columnIndex} ?? 0);
                $rows[] = [
                    'row' => $rowLabel,
                    'column' => $columnLabel,
                    'r' => $correlation,
                    'pairwise_n' => $pairwiseN,
                    'label' => $correlation === null ? 'n/a' : number_format($correlation, 2, '.', ''),
                ];
            }
        }

        return $rows;
    }

    private function finiteFloatOrNull(mixed $value): ?float
    {
        if ($value === null) {
            return null;
        }

        $number = (float) $value;

        return is_finite($number) ? $number : null;
    }

    private function metaFor(string $name, Builder $query, string $condition, array $columns, int $total): array
    {
        $meta = [
            'chart' => $name,
            'condition' => $condition,
            'n_total' => $total,
            'columns' => $columns,
        ];

        if ($name === 'daily_usage_to_gender_and_device') {
            return $meta + [
                'title' => 'Mean Daily Usage by Gender and Device',
                'subtitle' => $this->nSubtitle($total, [
                    'Mean with 95% CI; observational data, not causal evidence; groups with n < 30 are marked and CI hidden.',
                ]),
                'n_valid' => $this->validN($query, 'daily_usage_hours'),
                'small_n_threshold' => self::SMALL_N_THRESHOLD,
                'confidence_level' => 0.95,
            ];
        }

        if ($name === 'corr_chart') {
            $caveat = 'Pearson correlation; pairwise valid n is shown in each tooltip; observational data, not causal evidence.';
            if ($total < self::SMALL_N_THRESHOLD) {
                $caveat .= ' Correlation may be unstable when n < 30.';
            }

            return $meta + [
                'title' => 'Correlation Matrix',
                'subtitle' => $this->nSubtitle($total, [$caveat]),
                'pairwise_n_rule' => 'Pairwise complete observations per row/column pair.',
            ];
        }

        if ($name === 'usage_hist') {
            return $meta + [
                'title' => 'Daily Usage Hours Distribution',
                'subtitle' => $this->nSubtitle($total),
                'n_valid' => $this->validN($query, 'daily_usage_hours'),
                'bin' => ['method' => 'maxbins', 'maxbins' => 20],
            ];
        }

        if ($name === 'daily_usage_gpa_relation') {
            return $this->scatterMeta($meta, $query, $total, 'Daily Usage and Academic Performance', 'academic_performance_gpa', 'daily_usage_hours', 'n = {valid:,} of {total:,} (records without GPA excluded). LOESS trend line.', 'Primary_Platform');
        }

        if ($name === 'daily_usage_sleep_duration_relation') {
            return $this->scatterMeta($meta, $query, $total, 'Daily Usage and Sleep Duration', 'sleep_duration_hours', 'daily_usage_hours', 'n = {total:,}. LOESS trend line for all records.', 'Age');
        }

        if ($name === 'daily_usage_mental_health_relation') {
            return $this->scatterMeta($meta, $query, $total, 'Daily Usage and Mental Health Index', 'mental_health_index', 'daily_usage_hours', 'n = {total:,}. LOESS trend line for all records.', 'Age');
        }

        if ($name === 'daily_usage_sleep_quality_relation') {
            $caveat = 'Observational association; not evidence of causality.';
            $meta['title'] = 'Daily Usage and Sleep Quality';
            $meta['subtitle'] = [$caveat, 'n = '.number_format($total)];
            $meta['n_valid'] = $this->validN($query, 'sleep_quality_score');
            $meta['pairwise_pearson'] = $this->correlation($query, 'sleep_quality_score', 'daily_usage_hours');
            $meta['shared_parameters'] = ['nearest'];
            $meta['category_counts'] = array_map(fn (string $category): array => [
                'category' => $category,
                'count' => (int) (clone $query)->where('sleep_quality_category', $category)->count(),
            ], self::SLEEP_QUALITY_ORDER);

            return $meta;
        }

        if ($name === 'impact_by_usage') {
            return $meta + [
                'title' => 'Overall Impact by Daily Usage Category',
                'subtitle' => [
                    'Compared by daily usage category; observational data, not causal evidence.',
                    'n = '.number_format($total),
                ],
                'n_valid' => $total,
            ];
        }

        if ($name === 'outcome_distributions_by_usage') {
            $groups = $this->outcomeGroups($query);
            $valid = [];
            foreach (self::OUTCOME_ORDER as [$field, $label]) {
                $valid[$label] = $this->validN($query, strtolower($field));
            }

            return $meta + [
                'data_format' => 'wide',
                'title' => 'Outcome Distributions by Daily Usage Category',
                'subtitle' => $this->nSubtitle($total, [
                    'Compared by daily usage category; observational data, not causal evidence.',
                ], array_map(static fn (array $outcome): array => [$outcome[0], $outcome[1]], self::OUTCOME_ORDER), $query),
                'valid_n' => $valid,
                'groups' => $groups,
                'datasets' => ['group_counts' => $groups],
            ];
        }

        if ($name === 'late_night_impact') {
            return $meta + [
                'title' => 'Overall Impact Compared by Late-Night Usage',
                'subtitle' => [
                    'Compared by late-night usage; observational data, not causal evidence.',
                    'n = '.number_format($total),
                ],
                'valid_n' => [
                    'Late Night Usage' => $this->validN($query, 'late_night_usage'),
                    'Overall Impact' => $this->validN($query, 'overall_impact'),
                ],
            ];
        }

        if ($name === 'late_night_numeric_outcomes') {
            $groups = $this->lateNightGroups($query);
            $valid = [];
            foreach (self::OUTCOME_ORDER as [$field, $label]) {
                $valid[$label] = $this->validN($query, strtolower($field));
            }

            return $meta + [
                'data_format' => 'wide',
                'title' => 'Outcomes Compared by Late-Night Usage',
                'subtitle' => $this->nSubtitle($total, [
                    'Compared by late-night usage; observational data, not causal evidence.',
                ], self::OUTCOME_ORDER, $query),
                'valid_n' => $valid,
                'groups' => $groups,
                'datasets' => ['group_counts' => $groups],
            ];
        }

        if ($name === 'platform_impact') {
            return $meta + [
                'title' => 'Overall Impact by Primary Platform',
                'subtitle' => [
                    'Compared by primary platform; observational data, not causal evidence.',
                    'n = '.number_format($total),
                ],
                'n_valid' => $total,
            ];
        }

        if ($name === 'academic_and_platform_comp') {
            return $meta + [
                'title' => 'Academic Level by Primary Platform',
                'subtitle' => array_merge($this->nSubtitle($total), ['Cells with n < 30 are marked SMALL n (<30).']),
                'n_valid' => $total,
                'small_n_threshold' => 30,
            ];
        }

        if ($name === 'stress_by_comparison') {
            $groups = $this->comparisonGroups($query);

            return $meta + [
                'title' => 'Perceived Stress by Social Comparison Frequency',
                'subtitle' => $this->nSubtitle($total, [
                    'Compared by social comparison frequency; observational data, not causal evidence.',
                ], [['Perceived_Stress_Score', 'Perceived Stress Score']], $query),
                'valid_n' => $this->validN($query, 'perceived_stress_score'),
                'groups' => $groups,
                'datasets' => ['group_counts' => $groups],
            ];
        }

        if ($name === 'weekend_hist') {
            return $meta + [
                'title' => 'Weekend Extra Hours Distribution',
                'subtitle' => [
                    'Histogram with 0.5-hour bin width.',
                    'n = '.number_format($total),
                ],
                'n_valid' => $this->validN($query, 'weekend_extra_hours'),
                'bin' => ['method' => 'fixed', 'width_hours' => 0.5],
            ];
        }

        throw new \RuntimeException("Metadata chart belum dipetakan: {$name}");
    }

    private function scatterMeta(
        array $meta,
        Builder $query,
        int $total,
        string $title,
        string $x,
        string $y,
        string $subtitle,
        string $panelGroup
    ): array {
        $valid = $this->validN($query, $x);
        $subtitle = strtr($subtitle, [
            '{valid:,}' => number_format($valid),
            '{total:,}' => number_format($total),
        ]);

        return $meta + [
            'title' => $title,
            'subtitle' => ['Observational association; not evidence of causality.', $subtitle],
            'n_total' => $total,
            'n_valid' => $valid,
            'pairwise_pearson' => $this->correlation($query, $x, $y),
            'shared_parameters' => ['brush'],
            'panel_group' => $panelGroup,
        ];
    }

    private function outcomeGroups(Builder $query): array
    {
        $groups = [];
        foreach (self::USAGE_ORDER as $order => $category) {
            $categoryQuery = (clone $query)->where('daily_usage_category', $category);
            foreach (self::OUTCOME_ORDER as [$field, $label]) {
                $valid = $this->validN($categoryQuery, strtolower($field));
                $groups[] = [
                    'Lookup_Key' => "{$label}|{$category}",
                    'Group_Label' => $this->groupLabel($category, $valid),
                    'Group_Order' => $order,
                ];
            }
        }

        return $groups;
    }

    private function lateNightGroups(Builder $query): array
    {
        $groups = [];
        foreach ([['No', false], ['Yes', true]] as [$label, $value]) {
            $groupQuery = (clone $query)->where('late_night_usage', $value);
            foreach (self::OUTCOME_ORDER as [$field, $outcome]) {
                $valid = $this->validN($groupQuery, strtolower($field));
                $groups[] = [
                    'Lookup_Key' => "{$outcome}|{$label}",
                    'Group_Label' => $this->groupLabel($label, $valid),
                    'Group_Order' => $label === 'No' ? 0 : 1,
                ];
            }
        }

        return $groups;
    }

    private function comparisonGroups(Builder $query): array
    {
        $groups = [];
        foreach (self::COMPARISON_ORDER as $order => $category) {
            $valid = $this->validN(
                (clone $query)->where('social_comparison_frequency', $category),
                'perceived_stress_score'
            );
            $groups[] = [
                'Social_Comparison_Frequency' => $category,
                'Comparison_Order' => $order,
                'Comparison_Label' => $this->groupLabel($category, $valid),
                'Valid_N' => $valid,
            ];
        }

        return $groups;
    }

    private function nSubtitle(
        int $total,
        array $caveats = [],
        array $validColumns = [],
        ?Builder $query = null
    ): array {
        $lines = $caveats;
        if ($validColumns !== []) {
            if ($query === null) {
                throw new \LogicException('Query diperlukan untuk subtitle valid n.');
            }

            $counts = [];
            foreach ($validColumns as [$column, $label]) {
                $counts[] = explode(' (', $label)[0].' '.number_format($this->validN($query, strtolower($column)));
            }
            $lines[] = 'Valid n (of '.number_format($total).'): '.implode('; ', $counts);
        } else {
            $lines[] = 'n = '.number_format($total);
        }

        return $lines;
    }

    private function validN(Builder $query, string $column): int
    {
        return (int) (clone $query)->whereNotNull($column)->count();
    }

    private function correlation(Builder $query, string $x, string $y): ?float
    {
        $value = (clone $query)
            ->selectRaw("corr(\"{$x}\", \"{$y}\") as value")
            ->value('value');

        return $value === null ? null : (float) $value;
    }

    private function groupLabel(string $name, int $n): string
    {
        return $name.' (n = '.number_format($n).')'.($n < 30 ? '; SMALL n' : '');
    }
}
