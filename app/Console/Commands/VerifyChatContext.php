<?php

namespace App\Console\Commands;

use App\Services\ChatContextService;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Throwable;

class VerifyChatContext extends Command
{
    protected $signature = 'chat:verify-context';

    protected $description = 'Compare chatbot summary means and valid counts with read-only database aggregates';

    private const METRICS = [
        'daily_usage' => 'daily_usage_hours',
        'sleep_duration' => 'sleep_duration_hours',
        'stress' => 'perceived_stress_score',
        'gpa' => 'academic_performance_gpa',
        'mental_health' => 'mental_health_index',
    ];

    private const COMPARISON_METRICS = [
        'sleep_duration' => 'sleep_duration_hours',
        'stress' => 'perceived_stress_score',
        'gpa' => 'academic_performance_gpa',
        'mental_health' => 'mental_health_index',
    ];

    public function handle(ChatContextService $contextService): int
    {
        try {
            $context = $contextService->build([]);
            $failures = [];
            $checks = 0;
            $this->verifyKpis($context, $failures, $checks);
            $this->verifyComparisons($context, $failures, $checks);
            $this->verifyEvidenceScope($context, $failures, $checks);
        } catch (Throwable) {
            $this->error('Could not verify chatbot context; the command made no database changes.');

            return self::FAILURE;
        }

        foreach ($failures as $failure) {
            $this->error($failure);
        }

        if ($failures !== []) {
            $this->error('Chat context verification failed: '.count($failures).' mismatch(es).');

            return self::FAILURE;
        }

        $this->info("Chat context verified: {$checks} read-only aggregate checks passed (means rounded to 2 decimals). No database changes made.");

        return self::SUCCESS;
    }

    private function verifyKpis(array $context, array &$failures, int &$checks): void
    {
        $select = [];
        foreach (self::METRICS as $name => $column) {
            $select[] = "avg({$column}) AS {$name}_mean";
            $select[] = "count({$column}) AS {$name}_n";
        }
        $expected = DB::table('social_media_records')->selectRaw(implode(",\n", $select))->first();

        foreach (self::METRICS as $name => $column) {
            $actual = $context['kpi'][$name];
            $this->compareInt("kpi.{$name}.n_valid", $actual['n_valid'], (int) $expected->{$name.'_n'}, $failures, $checks);
            $mean = $expected->{$name.'_mean'} === null ? null : round((float) $expected->{$name.'_mean'}, 2);
            $this->compareNumber("kpi.{$name}.mean", $actual['mean'], $mean, $failures, $checks);
        }
    }

    private function verifyComparisons(array $context, array &$failures, int &$checks): void
    {
        $groups = [
            'by_daily_usage_category' => 'daily_usage_category',
            'by_late_night_usage' => 'late_night_usage',
            'by_primary_platform' => 'primary_platform',
        ];

        foreach ($groups as $comparison => $groupColumn) {
            $select = ['count(*) AS n_group', 'count(overall_impact) AS overall_impact_n'];
            foreach (self::COMPARISON_METRICS as $name => $column) {
                $select[] = "avg({$column}) AS {$name}_mean";
                $select[] = "count({$column}) AS {$name}_n";
            }
            $select[] = "count(*) FILTER (WHERE overall_impact = 'Beneficial') AS impact_beneficial";
            $select[] = "count(*) FILTER (WHERE overall_impact = 'Neutral') AS impact_neutral";
            $select[] = "count(*) FILTER (WHERE overall_impact = 'Negative') AS impact_negative";

            $expectedRows = DB::table('social_media_records')
                ->whereNotNull($groupColumn)
                ->select($groupColumn)
                ->selectRaw(implode(",\n", $select))
                ->groupBy($groupColumn)
                ->get();
            $actualRows = collect($context['comparisons'][$comparison])->keyBy('value');

            foreach ($expectedRows as $expected) {
                $value = $groupColumn === 'late_night_usage'
                    ? (filter_var($expected->{$groupColumn}, FILTER_VALIDATE_BOOLEAN) ? 'true' : 'false')
                    : (string) $expected->{$groupColumn};
                $path = "comparisons.{$comparison}.{$value}";
                $actual = $actualRows->get($value);
                if ($actual === null) {
                    $failures[] = "{$path}: group missing from context.";
                    continue;
                }

                $groupSize = (int) $expected->n_group;
                $this->compareInt("{$path}.n_group", $actual['n_group'], $groupSize, $failures, $checks);
                foreach (self::COMPARISON_METRICS as $name => $column) {
                    $metric = $actual['metrics'][$name];
                    $valid = (int) $expected->{$name.'_n'};
                    $this->compareInt("{$path}.metrics.{$name}.n_valid", $metric['n_valid'], $valid, $failures, $checks);
                    $mean = $expected->{$name.'_mean'} === null ? null : round((float) $expected->{$name.'_mean'}, 2);
                    $this->compareNumber("{$path}.metrics.{$name}.mean", $metric['mean'], $mean, $failures, $checks);
                }

                if (in_array($comparison, ['by_daily_usage_category', 'by_primary_platform'], true)) {
                    $impactN = (int) $expected->overall_impact_n;
                    $counts = [
                        'Beneficial' => (int) $expected->impact_beneficial,
                        'Neutral' => (int) $expected->impact_neutral,
                        'Negative' => (int) $expected->impact_negative,
                    ];
                    $this->compareInt("{$path}.overall_impact.n_valid", $actual['overall_impact']['n_valid'], $impactN, $failures, $checks);
                    $this->compareInt("{$path}.overall_impact.n_missing", $actual['overall_impact']['n_missing'], $groupSize - $impactN, $failures, $checks);
                    $this->compareBoolean("{$path}.overall_impact.small_sample", $actual['overall_impact']['small_sample'], $impactN < 30, $failures, $checks);
                    foreach ($counts as $label => $count) {
                        $this->compareInt("{$path}.overall_impact.counts.{$label}", $actual['overall_impact']['counts'][$label], $count, $failures, $checks);
                        $share = $impactN === 0 ? null : round(100 * $count / $impactN, 2);
                        $this->compareNumber("{$path}.overall_impact.share_percent.{$label}", $actual['overall_impact']['share_percent'][$label], $share, $failures, $checks);
                    }
                }
            }

            $this->line("Checked {$comparison}: ".$expectedRows->count().' group(s).');
        }
    }

    private function verifyEvidenceScope(array $context, array &$failures, int &$checks): void
    {
        $checks++;
        $expected = 'Observational survey data describes group differences and associations; it cannot establish cause and effect.';
        if (($context['evidence_scope'] ?? null) !== $expected) {
            $failures[] = 'evidence_scope: observational, non-causal limitation is missing.';
        }
    }

    private function compareInt(string $path, mixed $actual, int $expected, array &$failures, int &$checks): void
    {
        $checks++;
        if (!is_int($actual) || $actual !== $expected) {
            $failures[] = "{$path}: expected {$expected}, got ".var_export($actual, true).'.';
        }
    }

    private function compareNumber(string $path, mixed $actual, ?float $expected, array &$failures, int &$checks): void
    {
        $checks++;
        if ($expected === null) {
            if ($actual !== null) {
                $failures[] = "{$path}: expected null, got ".var_export($actual, true).'.';
            }

            return;
        }
        if ((!is_float($actual) && !is_int($actual)) || abs((float) $actual - $expected) > 1e-9) {
            $failures[] = "{$path}: expected {$expected}, got ".var_export($actual, true).'.';
        }
    }

    private function compareBoolean(string $path, mixed $actual, bool $expected, array &$failures, int &$checks): void
    {
        $checks++;
        if (!is_bool($actual) || $actual !== $expected) {
            $failures[] = "{$path}: expected ".($expected ? 'true' : 'false').', got '.var_export($actual, true).'.';
        }
    }
}
