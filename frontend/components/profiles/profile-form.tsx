"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Loader2 } from "lucide-react";

export interface ProfileData {
  id?: string;
  model: string;
  model_api_key: string;
  query: string;
  validation_prompt?: string | null;
  cover_letter_prompt: string;
  cover_letter_refinement_prompt?: string | null;
  screening_question_prompt?: string | null;
  screening_question_refinement_prompt?: string | null;
  telegram_api: string;
  telegram_receiver_id: string;
  generate_draft_even_if_have_attachments: boolean;
  total_spend_usd: number;
  hire_rate: number;
  review: number;
  active_hours_start?: number | null;
  active_hours_end?: number | null;
}

interface ProfileFormProps {
  initialData?: Partial<ProfileData>;
  onSubmit: (data: Partial<ProfileData>) => Promise<void>;
  onCancel: () => void;
  isSubmitting: boolean;
  error: string | null;
  readonly?: boolean;
  onEdit?: () => void;
}

export function ProfileForm({
  initialData,
  onSubmit,
  isSubmitting,
  error,
  readonly = false,
}: ProfileFormProps) {
  const [formData, setFormData] = useState<Partial<ProfileData>>(
    initialData || {
      model: "",
      model_api_key: "",
      query: "",
      validation_prompt: "",
      cover_letter_prompt: "",
      cover_letter_refinement_prompt: "",
      screening_question_prompt: "",
      screening_question_refinement_prompt: "",
      telegram_api: "",
      telegram_receiver_id: "",
      generate_draft_even_if_have_attachments: false,
      total_spend_usd: 1.0,
      hire_rate: 40.0,
      review: 4.0,
      active_hours_start: null,
      active_hours_end: null,
    },
  );

  const isDirty = React.useMemo(() => {
    if (!initialData) return true;

    // Compare fields that are in ProfileData
    const fields: (keyof ProfileData)[] = [
      "model",
      "model_api_key",
      "query",
      "validation_prompt",
      "cover_letter_prompt",
      "cover_letter_refinement_prompt",
      "screening_question_prompt",
      "screening_question_refinement_prompt",
      "telegram_api",
      "telegram_receiver_id",
      "generate_draft_even_if_have_attachments",
      "total_spend_usd",
      "hire_rate",
      "review",
      "active_hours_start",
      "active_hours_end",
    ];

    for (const field of fields) {
      const initialValue = initialData[field];
      const currentValue = formData[field];

      // Handle null vs undefined vs empty string for text fields
      if (
        (initialValue || "") !== (currentValue || "") &&
        !(initialValue === null && currentValue === "") &&
        !(initialValue === "" && currentValue === null)
      ) {
        return true;
      }
    }

    return false;
  }, [formData, initialData]);

  const [showValidation, setShowValidation] = useState(
    !!initialData?.validation_prompt,
  );
  const [showCoverLetterRefinement, setShowCoverLetterRefinement] = useState(
    !!initialData?.cover_letter_refinement_prompt,
  );
  const [showScreening, setShowScreening] = useState(
    !!initialData?.screening_question_prompt,
  );
  const [showScreeningRefinement, setShowScreeningRefinement] = useState(
    !!initialData?.screening_question_refinement_prompt,
  );

  const handleToggleChange = (
    toggleSetter: (val: boolean) => void,
    fieldsToClear: (keyof ProfileData)[],
    newValue: boolean,
  ) => {
    toggleSetter(newValue);
    if (!newValue) {
      setFormData((prev) => {
        const updated = { ...prev };
        fieldsToClear.forEach((field) => {
          // @ts-expect-error: field is known to be a string property in this context
          updated[field] = "";
        });
        return updated;
      });
    }
  };

  const handleChange = (
    field: keyof ProfileData,
    value: string | number | boolean,
  ) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const submitHandler = (e: React.FormEvent) => {
    e.preventDefault();

    const payload = { ...formData };

    if (!showValidation) {
      payload.validation_prompt = null;
    }

    if (!showCoverLetterRefinement) {
      payload.cover_letter_refinement_prompt = null;
    }

    if (!showScreening) {
      payload.screening_question_prompt = null;
    }

    if (!showScreeningRefinement) {
      payload.screening_question_refinement_prompt = null;
    }

    void onSubmit(payload);
  };

  return (
    <form
      onSubmit={submitHandler}
      className="space-y-6 max-h-[75vh] overflow-y-auto px-1"
    >
      {error && (
        <div className="bg-destructive/15 text-destructive p-3 rounded-md text-sm border border-destructive/20">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="model">Model Name (LangChain)</Label>
          <Input
            id="model"
            value={formData.model}
            onChange={(e) => handleChange("model", e.target.value)}
            required
            readOnly={readonly}
            className="bg-muted/30 dark:bg-black/10 border-muted-foreground/10 focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all font-medium"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="model_api_key">Model API Key (Plain Text)</Label>
          <Input
            id="model_api_key"
            type="text"
            value={formData.model_api_key}
            onChange={(e) => handleChange("model_api_key", e.target.value)}
            required
            readOnly={readonly}
            className="bg-muted/30 dark:bg-black/10 border-muted-foreground/10 focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all font-medium"
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="query">Search Query</Label>
        <Input
          id="query"
          placeholder=""
          value={formData.query}
          onChange={(e) => handleChange("query", e.target.value)}
          required
          readOnly={readonly}
          className="bg-muted/30 dark:bg-black/10 border-muted-foreground/10 focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all font-medium"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="space-y-2">
          <Label htmlFor="telegram_api">
            Telegram Bot API Token (Plain Text)
          </Label>
          <Input
            id="telegram_api"
            type="text"
            value={formData.telegram_api}
            onChange={(e) => handleChange("telegram_api", e.target.value)}
            required
            readOnly={readonly}
            className="bg-muted/30 dark:bg-black/10 border-muted-foreground/10 focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all font-medium"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="telegram_receiver_id">Telegram Chat ID</Label>
          <Input
            id="telegram_receiver_id"
            value={formData.telegram_receiver_id}
            onChange={(e) =>
              handleChange("telegram_receiver_id", e.target.value)
            }
            required
            readOnly={readonly}
            className="bg-muted/30 dark:bg-black/10 border-muted-foreground/10 focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all font-medium"
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="cover_letter_prompt">Cover Letter Prompt</Label>
        <Textarea
          id="cover_letter_prompt"
          value={formData.cover_letter_prompt}
          onChange={(e) => handleChange("cover_letter_prompt", e.target.value)}
          required
          readOnly={readonly}
          className="min-h-25 bg-muted/30 dark:bg-black/10 border-muted-foreground/10 focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all font-medium text-sm"
        />
      </div>

      <div className="space-y-4 rounded-lg border p-4">
        <div className="flex items-center justify-between">
          <Label
            htmlFor="cl_refinement_toggle"
            className="text-base font-medium"
          >
            Refine Cover Letter
          </Label>
          <Switch
            id="cl_refinement_toggle"
            checked={showCoverLetterRefinement}
            onCheckedChange={(val) =>
              handleToggleChange(
                setShowCoverLetterRefinement,
                ["cover_letter_refinement_prompt"],
                val,
              )
            }
            disabled={readonly}
          />
        </div>
        {showCoverLetterRefinement && (
          <div className="space-y-2 animate-in fade-in slide-in-from-top-2">
            <Label htmlFor="cover_letter_refinement_prompt">
              Refinement Prompt
            </Label>
            <Textarea
              id="cover_letter_refinement_prompt"
              value={formData.cover_letter_refinement_prompt || ""}
              onChange={(e) =>
                handleChange("cover_letter_refinement_prompt", e.target.value)
              }
              readOnly={readonly}
              className="min-h-20 bg-muted/30 dark:bg-black/10 border-muted-foreground/10 focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all text-sm"
            />
          </div>
        )}
      </div>

      <div className="space-y-4 rounded-lg border p-4 bg-card/50">
        <div className="flex items-center justify-between">
          <Label htmlFor="validation_toggle" className="text-base font-medium">
            Validation Logic
          </Label>
          <Switch
            id="validation_toggle"
            checked={showValidation}
            onCheckedChange={(val) =>
              handleToggleChange(setShowValidation, ["validation_prompt"], val)
            }
            disabled={readonly}
          />
        </div>
        {showValidation && (
          <div className="space-y-2 animate-in fade-in slide-in-from-top-2 pt-2">
            <Label htmlFor="validation_prompt">Validation Prompt</Label>
            <Textarea
              id="validation_prompt"
              value={formData.validation_prompt || ""}
              onChange={(e) =>
                handleChange("validation_prompt", e.target.value)
              }
              readOnly={readonly}
              placeholder="Enter validation logic here..."
              className="min-h-37.5 font-mono text-sm bg-muted/30 dark:bg-black/10 border-muted-foreground/10 focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all"
            />
          </div>
        )}
      </div>

      <div className="space-y-4 rounded-lg border p-4 bg-card/50">
        <div className="flex items-center justify-between">
          <Label htmlFor="screening_toggle" className="text-base font-medium">
            Screening Questions
          </Label>
          <Switch
            id="screening_toggle"
            checked={showScreening}
            onCheckedChange={(val) => {
              handleToggleChange(
                setShowScreening,
                ["screening_question_prompt"],
                val,
              );

              if (!val) {
                handleToggleChange(
                  setShowScreeningRefinement,
                  ["screening_question_refinement_prompt"],
                  false,
                );
              }
            }}
            disabled={readonly}
          />
        </div>

        {showScreening && (
          <div className="space-y-4 animate-in fade-in slide-in-from-top-2 pt-2 border-t mt-4">
            <div className="space-y-2">
              <Label htmlFor="screening_question_prompt">
                Generation Prompt
              </Label>
              <Textarea
                id="screening_question_prompt"
                value={formData.screening_question_prompt || ""}
                onChange={(e) =>
                  handleChange("screening_question_prompt", e.target.value)
                }
                readOnly={readonly}
                placeholder="Prompt to generate answers for screening questions..."
                className="min-h-30 font-mono text-sm bg-muted/30 dark:bg-black/10 border-muted-foreground/10 focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all"
              />
            </div>

            <div className="flex items-center justify-between pt-2">
              <Label
                htmlFor="screening_refinement_toggle"
                className="text-sm font-medium text-muted-foreground"
              >
                Refine Answers
              </Label>
              <Switch
                id="screening_refinement_toggle"
                checked={showScreeningRefinement}
                onCheckedChange={(val) =>
                  handleToggleChange(
                    setShowScreeningRefinement,
                    ["screening_question_refinement_prompt"],
                    val,
                  )
                }
                disabled={readonly || !showScreening}
              />
            </div>

            {showScreeningRefinement && (
              <div className="space-y-2 animate-in fade-in slide-in-from-top-2">
                <Label htmlFor="screening_question_refinement_prompt">
                  Refinement Prompt
                </Label>
                <Textarea
                  id="screening_question_refinement_prompt"
                  value={formData.screening_question_refinement_prompt || ""}
                  onChange={(e) =>
                    handleChange(
                      "screening_question_refinement_prompt",
                      e.target.value,
                    )
                  }
                  readOnly={readonly}
                  placeholder="Prompt to refine or format the generated answers..."
                  className={
                    readonly
                      ? "min-h-30 bg-muted/50 text-muted-foreground font-mono text-sm border-none shadow-none"
                      : "min-h-30 font-mono text-sm bg-white/50 dark:bg-black/20 border-muted-foreground/20 focus:border-primary/50 transition-all"
                  }
                />
              </div>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="space-y-2">
          <Label htmlFor="hire_rate">Min Hire Rate (%)</Label>
          <Input
            id="hire_rate"
            type="number"
            min="0"
            max="100"
            step="0.1"
            value={formData.hire_rate}
            onChange={(e) => {
              const strVal = e.target.value;
              if (strVal === "") {
                handleChange("hire_rate", 0);
                return;
              }
              let val = parseFloat(strVal);
              if (isNaN(val)) val = 0;
              if (val > 100) val = 100;
              if (val < 0) val = 0;
              handleChange("hire_rate", val);
            }}
            required
            readOnly={readonly}
            className="bg-muted/30 dark:bg-black/10 border-muted-foreground/10 focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all font-medium"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="review">Min Review Score (0-5)</Label>
          <Input
            id="review"
            type="number"
            min="0"
            max="5"
            step="0.1"
            value={formData.review}
            onChange={(e) => {
              const strVal = e.target.value;
              if (strVal === "") {
                handleChange("review", 0);
                return;
              }
              let val = parseFloat(strVal);
              if (isNaN(val)) val = 0;
              if (val > 5) val = 5;
              if (val < 0) val = 0;
              handleChange("review", val);
            }}
            required
            readOnly={readonly}
            className="bg-muted/30 dark:bg-black/10 border-muted-foreground/10 focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all font-medium"
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor="total_spend_usd">Min Spend ($)</Label>
          <Input
            id="total_spend_usd"
            type="number"
            min="0"
            step="1"
            value={formData.total_spend_usd}
            onChange={(e) => {
              const strVal = e.target.value;
              if (strVal === "") {
                handleChange("total_spend_usd", 0);
                return;
              }
              let val = parseFloat(strVal);
              if (isNaN(val)) val = 0;
              if (val < 0) val = 0;
              handleChange("total_spend_usd", val);
            }}
            required
            readOnly={readonly}
            className="bg-muted/30 dark:bg-black/10 border-muted-foreground/10 focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all font-medium"
          />
        </div>
      </div>

      <div className="flex items-center space-x-2 py-2">
        <input
          type="checkbox"
          id="generate_draft_even_if_have_attachments"
          className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
          checked={formData.generate_draft_even_if_have_attachments}
          onChange={(e) =>
            handleChange(
              "generate_draft_even_if_have_attachments",
              e.target.checked,
            )
          }
          disabled={readonly}
        />
        <Label htmlFor="generate_draft_even_if_have_attachments">
          Generate draft even if job has attachments
        </Label>
      </div>

      <div className="space-y-4 rounded-lg border p-4 bg-card/50">
        <div className="flex items-center justify-between">
          <Label className="text-base font-medium">Active Hours (UTC)</Label>
          <span className="text-xs text-muted-foreground">
            Leave empty for 24/7 processing
          </span>
        </div>
        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label htmlFor="active_hours_start">Start Hour (0-23)</Label>
            <Input
              id="active_hours_start"
              type="number"
              min="0"
              max="23"
              placeholder="e.g. 7"
              value={formData.active_hours_start ?? ""}
              onChange={(e) => {
                const val = e.target.value;
                if (val === "") {
                  handleChange("active_hours_start", null as unknown as number);
                } else {
                  let num = parseInt(val, 10);
                  if (isNaN(num)) num = 0;
                  if (num < 0) num = 0;
                  if (num > 23) num = 23;
                  handleChange("active_hours_start", num);
                }
              }}
              readOnly={readonly}
              className="bg-muted/30 dark:bg-black/10 border-muted-foreground/10 focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all font-medium"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="active_hours_end">End Hour (0-23)</Label>
            <Input
              id="active_hours_end"
              type="number"
              min="0"
              max="23"
              placeholder="e.g. 16"
              value={formData.active_hours_end ?? ""}
              onChange={(e) => {
                const val = e.target.value;
                if (val === "") {
                  handleChange("active_hours_end", null as unknown as number);
                } else {
                  let num = parseInt(val, 10);
                  if (isNaN(num)) num = 0;
                  if (num < 0) num = 0;
                  if (num > 23) num = 23;
                  handleChange("active_hours_end", num);
                }
              }}
              readOnly={readonly}
              className="bg-muted/30 dark:bg-black/10 border-muted-foreground/10 focus:border-primary/50 focus:ring-1 focus:ring-primary/20 transition-all font-medium"
            />
          </div>
        </div>
        {formData.active_hours_start != null &&
          formData.active_hours_end != null && (
            <div className="pt-2 border-t space-y-1">
              {formData.active_hours_start === formData.active_hours_end ? (
                <div className="text-sm text-orange-500 font-medium">
                  Start and end hour cannot be the same. Use a time range.
                </div>
              ) : (
                <>
                  <div className="text-sm text-muted-foreground">
                    <span className="font-medium">
                      Your local time (
                      {Intl.DateTimeFormat().resolvedOptions().timeZone}):{" "}
                    </span>
                    {(() => {
                      const offsetMinutes = new Date().getTimezoneOffset();
                      const offsetHours = -offsetMinutes / 60;
                      const startLocal =
                        (formData.active_hours_start + offsetHours + 24) % 24;
                      const endLocal =
                        (formData.active_hours_end + offsetHours + 24) % 24;
                      const formatHour = (h: number) => {
                        const hour = Math.floor(h);
                        const ampm = hour >= 12 ? "PM" : "AM";
                        const hour12 = hour % 12 || 12;
                        return `${hour12}:00 ${ampm}`;
                      };
                      const start = formData.active_hours_start;
                      const end = formData.active_hours_end;
                      const isOvernight = start > end;
                      return (
                        <span className="font-mono">
                          {formatHour(startLocal)} to {formatHour(endLocal)}
                          {isOvernight && " (overnight)"}
                        </span>
                      );
                    })()}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    <span className="font-medium">Duration: </span>
                    <span className="font-mono">
                      {(() => {
                        const start = formData.active_hours_start;
                        const end = formData.active_hours_end;
                        const duration =
                          start < end ? end - start : 24 - start + end;
                        return `${duration} hours`;
                      })()}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}
      </div>

      <div className="flex justify-end gap-2 pt-4">
        {!readonly && (
          <Button
            type="submit"
            disabled={
              isSubmitting ||
              !isDirty ||
              (formData.active_hours_start != null &&
                formData.active_hours_end != null &&
                formData.active_hours_start === formData.active_hours_end)
            }
          >
            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            {initialData ? "Save Changes" : "Create Profile"}
          </Button>
        )}
      </div>
    </form>
  );
}
