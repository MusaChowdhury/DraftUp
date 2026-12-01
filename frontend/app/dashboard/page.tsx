"use client";

import React from "react";
import { useAuth } from "@/lib/backend-auth-context";
import { useRouter } from "next/navigation";
import { DrafterMetrics, getMetrics } from "@/lib/backend-client-wrapper";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Activity, Clock, Database, Server, Zap } from "lucide-react";

export default function MetricsPage() {
  const { user } = useAuth();

  const [metrics, setMetrics] = React.useState<DrafterMetrics | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const router = useRouter();

  React.useEffect(() => {
    if (!user) return;

    if (user.role !== "admin") {
      router.push("/dashboard/profiles/self");
      return;
    }

    const fetchData = async () => {
      const { data, error } = await getMetrics();
      if (error) {
        setError(error);
      } else if (data) {
        setMetrics(data);
        setError(null);
      }
    };

    void fetchData();
    const intervalId = setInterval(() => {
      void fetchData();
    }, 1000);

    return () => clearInterval(intervalId);
  }, [user, router]);

  if (!user || user.role !== "admin") {
    return <div className="p-4">Loading...</div>;
  }

  return (
    <div className="space-y-6 h-full flex flex-col overflow-y-auto pb-6 p-1 lg:p-2">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Metrics</h2>
        <p className="text-muted-foreground">
          Estimated system metrics and configuration.
        </p>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-md">
          {error}
        </div>
      )}

      {metrics && (
        <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          <Card className="col-span-full lg:col-span-1">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Activity className="h-5 w-5 text-blue-500" />
                Scanner Status
              </CardTitle>
              <CardDescription>Scanner module statistics</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex justify-between items-center border-b pb-2">
                <span className="text-sm font-medium">Active Profiles</span>
                <span className="text-2xl font-bold">
                  {metrics.scanner.active_profile_count}
                </span>
              </div>
              <div className="flex justify-between items-center border-b pb-2">
                <span className="text-sm font-medium">
                  Maximum API Calls/Day
                </span>
                <span className="text-2xl font-bold">
                  {metrics.scanner.system_limit_api_calls_per_day}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-sm font-medium">
                  Minimum Profile Refresh Interval
                </span>
                <span className="text-2xl font-bold">
                  {metrics.scanner.profile_refresh_interval_seconds}s
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Database className="h-5 w-5 text-indigo-500" />
                Scanner Settings
              </CardTitle>
              <CardDescription>Profile scanning configuration</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="space-y-1">
                <span className="text-xs text-muted-foreground uppercase tracking-wider">
                  Batch Size
                </span>
                <div className="flex items-center gap-2">
                  <Server className="h-4 w-4 text-muted-foreground" />
                  <span className="font-medium">
                    {metrics.scanner.settings.batch_size} profiles
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-xs text-muted-foreground uppercase tracking-wider">
                  Cooldown
                </span>
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-muted-foreground" />
                  <span className="font-medium">
                    {metrics.scanner.settings.cooldown_seconds}s
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <span className="text-xs text-muted-foreground uppercase tracking-wider">
                  Staleness Threshold
                </span>
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-muted-foreground" />
                  <span className="font-medium">
                    {metrics.scanner.settings.staleness_threshold_seconds}s
                  </span>
                </div>
              </div>
            </CardContent>
          </Card>

          {metrics.profiles && (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Server className="h-5 w-5 text-purple-500" />
                  Profile Limits
                </CardTitle>
                <CardDescription>Per-user system constraints</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex justify-between items-center border-b pb-2">
                  <span className="text-sm font-medium">
                    Max Active Profiles
                  </span>
                  <span className="text-2xl font-bold">
                    {metrics.profiles.max_active_profiles_per_user}
                  </span>
                </div>
                <div className="flex justify-between items-center border-b pb-2">
                  <span className="text-sm font-medium">
                    Max Total Profiles
                  </span>
                  <span className="text-2xl font-bold">
                    {metrics.profiles.max_total_profiles_per_user}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-sm font-medium">
                    Max User-Initiated Job Queries / Day
                  </span>
                  <span className="text-2xl font-bold">
                    {metrics.profiles.max_job_queries_per_day_per_user}
                  </span>
                </div>
              </CardContent>
            </Card>
          )}

          <Card className="col-span-full lg:col-span-1">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Zap className="h-5 w-5 text-amber-500" />
                Job Search API
              </CardTitle>
              <CardDescription>
                Upwork API rate limits and usage
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-red-500"></span>
                  High Priority Settings
                </h4>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div className="bg-muted/50 p-2 rounded">
                    <span className="block text-xs text-muted-foreground">
                      Delay
                    </span>
                    <span className="font-medium">
                      {metrics.job_search.settings.high_priority.delay_seconds}s
                    </span>
                  </div>
                  <div className="bg-muted/50 p-2 rounded">
                    <span className="block text-xs text-muted-foreground">
                      Limit
                    </span>
                    <span className="font-medium">
                      {
                        metrics.job_search.settings.high_priority
                          .request_per_day
                      }
                      /day
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <h4 className="text-sm font-semibold mb-2 flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-blue-500"></span>
                  Low Priority Settings
                </h4>
                <div className="grid grid-cols-2 gap-2 text-sm">
                  <div className="bg-muted/50 p-2 rounded">
                    <span className="block text-xs text-muted-foreground">
                      Delay
                    </span>
                    <span className="font-medium">
                      {metrics.job_search.settings.low_priority.delay_seconds}s
                    </span>
                  </div>
                  <div className="bg-muted/50 p-2 rounded">
                    <span className="block text-xs text-muted-foreground">
                      Limit
                    </span>
                    <span className="font-medium">
                      {metrics.job_search.settings.low_priority.request_per_day}
                      /day
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t">
                <span className="text-sm font-medium block">
                  API Usage (Today)
                </span>
                <div className="grid grid-cols-2 gap-4">
                  <div className="bg-muted p-2 rounded-md text-center">
                    <span className="text-xs text-muted-foreground block">
                      High Priority
                    </span>
                    <span className="font-bold">
                      {metrics.job_search.high_priority_usage_today}
                    </span>
                  </div>
                  <div className="bg-muted p-2 rounded-md text-center">
                    <span className="text-xs text-muted-foreground block">
                      Low Priority
                    </span>
                    <span className="font-bold">
                      {metrics.job_search.low_priority_usage_today}
                    </span>
                  </div>
                </div>
              </div>

              <div className="space-y-2 pt-2 border-t">
                <span className="text-sm font-medium block">
                  Last 7 Days Usage
                </span>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b">
                        <th className="text-left py-1 font-medium">Date</th>
                        <th className="text-center py-1 font-medium">
                          High Priority
                        </th>
                        <th className="text-center py-1 font-medium">
                          Low Priority
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(
                        metrics.job_search.last_seven_days_usage,
                      ).map(([date, usage]) => (
                        <tr key={date} className="border-b last:border-b-0">
                          <td className="py-1 text-muted-foreground">{date}</td>
                          <td className="py-1 text-center font-mono">
                            {usage.high}
                          </td>
                          <td className="py-1 text-center font-mono">
                            {usage.low}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {!metrics && !error && (
        <div className="flex items-center justify-center h-64 text-muted-foreground">
          Loading metrics...
        </div>
      )}
    </div>
  );
}
