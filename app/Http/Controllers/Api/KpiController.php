<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Support\SocialMediaFilters;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class KpiController extends Controller
{
    public function __invoke(Request $request)
    {
        $filters = SocialMediaFilters::validate($request);
        if ($filters instanceof JsonResponse) {
            return $filters;
        }

        $query = SocialMediaFilters::apply(DB::table('social_media_records'), $filters);

        $r = $query->selectRaw("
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
        ")->first();

        $records = (int) $r->records;
        $number = fn ($v) => $v === null ? null : (float) $v;
        $stat = fn ($mean, $n) => [
            'mean' => $number($mean),
            'n_valid' => (int) $n,
            'n_total' => $records,
            'n_missing' => $records - (int) $n,
        ];
        $pct = fn ($count) => $records ? 100 * (int) $count / $records : null;

        return response()->json([
            'component' => 'kpi',
            'kpi' => [
                'records' => $records,
                'total_records' => DB::table('social_media_records')->count(),
                'daily_usage' => $stat($r->usage_mean, $r->usage_n) + ['median' => $number($r->usage_median)],
                'sleep_duration' => $stat($r->sleep_mean, $r->sleep_n),
                'mental_health' => $stat($r->mhi_mean, $r->mhi_n),
                'stress' => $stat($r->stress_mean, $r->stress_n),
                'gpa' => $stat($r->gpa_mean, $r->gpa_n),
                'impact_counts' => [
                    'Beneficial' => (int) $r->beneficial,
                    'Neutral' => (int) $r->neutral,
                    'Negative' => (int) $r->negative,
                ],
                'beneficial_pct' => $pct($r->beneficial),
                'neutral_pct' => $pct($r->neutral),
                'negative_pct' => $pct($r->negative),
            ],
        ]);
    }
}
