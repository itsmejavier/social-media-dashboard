<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('social_media_records', function (Blueprint $table) {
            $table->string('student_id')->primary();
            $table->smallInteger('age');
            $table->string('gender');
            $table->string('academic_level');
            $table->string('primary_platform');
            $table->double('daily_usage_hours');
            $table->double('weekend_extra_hours');
            $table->string('device_type');
            $table->double('sleep_duration_hours');
            $table->smallInteger('sleep_quality_score');
            $table->boolean('late_night_usage');
            $table->string('social_comparison_frequency');
            $table->double('perceived_stress_score')->nullable();
            $table->smallInteger('mental_health_index');
            $table->double('academic_performance_gpa')->nullable();
            $table->string('overall_impact');
            $table->boolean('perceived_stress_score_is_missing');
            $table->boolean('academic_performance_gpa_is_missing');
            $table->string('age_group');
            $table->string('daily_usage_category');
            $table->string('sleep_quality_category');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('social_media_records');
    }
};