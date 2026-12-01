"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Separator } from "@/components/ui/separator";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2, Play } from "lucide-react";
import {
  playgroundGenerate,
  PlaygroundRequest,
  PlaygroundResponse,
  previewCoverLetter,
  previewScreeningQuestion,
} from "@/lib/backend-client-wrapper";

export default function PlaygroundPage() {
  const [formData, setFormData] = useState<PlaygroundRequest>({
    model: "",
    model_api_key: "",
    job_title: "",
    job_description: "",
    screening_questions: [],
    validation_prompt: "",
    cover_letter_prompt: "",
    cover_letter_refinement_prompt: "",
    screening_question_prompt: "",
    screening_question_refinement_prompt: "",
  });

  const [screeningQuestionsText, setScreeningQuestionsText] = useState("");

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<PlaygroundResponse | null>(null);

  const [showValidation, setShowValidation] = useState(false);
  const [showRefinement, setShowRefinement] = useState(false);
  const [showScreening, setShowScreening] = useState(false);
  const [showScreeningRefinement, setShowScreeningRefinement] = useState(false);

  const [previewFormData, setPreviewFormData] = useState({
    job_title: "",
    job_description: "",
    existing_cover_letter: "",
    screening_questions_text: "",
  });
  const [manualPreviewResult, setManualPreviewResult] = useState<string | null>(
    null,
  );

  const handleChange = (
    field: keyof PlaygroundRequest,
    value: string | boolean | string[],
  ) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleScreeningQuestionsChange = (text: string) => {
    setScreeningQuestionsText(text);
    const questions = text.split("\n").filter((line) => line.trim() !== "");
    handleChange("screening_questions", questions);
  };

  const handlePreviewChange = (field: string, value: string) => {
    setPreviewFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleGenerate = async () => {
    setIsLoading(true);
    setError(null);
    setResult(null);

    const payload: PlaygroundRequest = {
      ...formData,
      validation_prompt: showValidation ? formData.validation_prompt : null,
      cover_letter_refinement_prompt: showRefinement
        ? formData.cover_letter_refinement_prompt
        : null,
      screening_question_prompt: showScreening
        ? formData.screening_question_prompt
        : null,
      screening_question_refinement_prompt: showScreeningRefinement
        ? formData.screening_question_refinement_prompt
        : null,
      screening_questions: showScreening ? formData.screening_questions : [],
    };

    try {
      const { data, error: apiError } = await playgroundGenerate(payload);
      if (apiError) {
        setError(apiError);
      } else {
        setResult(data);
      }
    } catch (e) {
      setError("An unexpected error occurred.");
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };
  const handleManualPreviewCoverLetter = async () => {
    setIsLoading(true);
    setError(null);

    const { data, error: apiError } = await previewCoverLetter(
      previewFormData.job_title,
      previewFormData.job_description,
      previewFormData.existing_cover_letter || null,
    );
    if (apiError) {
      setError(apiError);
    } else if (data) {
      setManualPreviewResult(data.message);
    }

    setIsLoading(false);
  };

  const handleManualPreviewScreening = async () => {
    setIsLoading(true);
    setError(null);
    const questions = previewFormData.screening_questions_text
      .split("\n")
      .filter((line) => line.trim() !== "");

    const { data, error: apiError } = await previewScreeningQuestion(
      previewFormData.job_title,
      previewFormData.job_description,
      questions,
      null,
    );
    if (apiError) {
      setError(apiError);
    } else if (data) {
      setManualPreviewResult(data.message);
    }
    setIsLoading(false);
  };

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-10 px-4 pt-6">
      <div>
        <h2 className="text-3xl font-bold tracking-tight">Playground</h2>
        <p className="text-muted-foreground">
          Test and iterate on your prompts and generation logic.
        </p>
      </div>

      <Tabs defaultValue="generate" className="w-full">
        <TabsList>
          <TabsTrigger value="generate">Test Generation</TabsTrigger>
          <TabsTrigger value="preview">Message Preview</TabsTrigger>
        </TabsList>

        <TabsContent value="generate" className="space-y-6 mt-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-6">
              <Card>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <div className="space-y-1">
                    <CardTitle>Configuration</CardTitle>
                    <CardDescription>
                      Setup your model and inputs
                    </CardDescription>
                  </div>
                  <Button onClick={handleGenerate} disabled={isLoading}>
                    {isLoading ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="mr-2 h-4 w-4" />
                    )}
                    Generate
                  </Button>
                </CardHeader>
                <CardContent className="space-y-4">
                  {error && (
                    <div className="bg-destructive/15 text-destructive p-3 rounded-md text-sm border border-destructive/20">
                      {error}
                    </div>
                  )}

                  <div className="space-y-2">
                    <Label htmlFor="model">Model</Label>
                    <Input
                      id="model"
                      value={formData.model}
                      onChange={(e) => handleChange("model", e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="model_api_key">API Key</Label>
                    <Input
                      id="model_api_key"
                      value={formData.model_api_key}
                      onChange={(e) =>
                        handleChange("model_api_key", e.target.value)
                      }
                    />
                  </div>

                  <Separator />

                  <div className="space-y-2">
                    <Label htmlFor="job_title">Job Title</Label>
                    <Textarea
                      id="job_title"
                      className="min-h-15"
                      value={formData.job_title}
                      onChange={(e) =>
                        handleChange("job_title", e.target.value)
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="job_description">Job Description</Label>
                    <Textarea
                      id="job_description"
                      className="min-h-37.5"
                      value={formData.job_description}
                      onChange={(e) =>
                        handleChange("job_description", e.target.value)
                      }
                    />
                  </div>

                  <Separator />

                  <div className="space-y-2">
                    <Label htmlFor="cover_letter_prompt">
                      Cover Letter Prompt
                    </Label>
                    <Textarea
                      id="cover_letter_prompt"
                      className="min-h-25"
                      value={formData.cover_letter_prompt}
                      onChange={(e) =>
                        handleChange("cover_letter_prompt", e.target.value)
                      }
                    />
                  </div>

                  <div className="flex items-center justify-between py-2">
                    <Label htmlFor="refinement_toggle">
                      Refine Cover Letter
                    </Label>
                    <Switch
                      id="refinement_toggle"
                      checked={showRefinement}
                      onCheckedChange={setShowRefinement}
                    />
                  </div>
                  {showRefinement && (
                    <div className="space-y-2 animate-in fade-in slide-in-from-top-2">
                      <Label htmlFor="cover_letter_refinement_prompt">
                        Refinement Prompt
                      </Label>
                      <Textarea
                        id="cover_letter_refinement_prompt"
                        value={formData.cover_letter_refinement_prompt || ""}
                        onChange={(e) =>
                          handleChange(
                            "cover_letter_refinement_prompt",
                            e.target.value,
                          )
                        }
                      />
                    </div>
                  )}

                  <div className="flex items-center justify-between py-2">
                    <Label htmlFor="validation_toggle">Validation</Label>
                    <Switch
                      id="validation_toggle"
                      checked={showValidation}
                      onCheckedChange={setShowValidation}
                    />
                  </div>
                  {showValidation && (
                    <div className="space-y-2 animate-in fade-in slide-in-from-top-2">
                      <Label htmlFor="validation_prompt">
                        Validation Prompt
                      </Label>
                      <Textarea
                        id="validation_prompt"
                        value={formData.validation_prompt || ""}
                        onChange={(e) =>
                          handleChange("validation_prompt", e.target.value)
                        }
                      />
                    </div>
                  )}

                  <Separator />

                  <div className="flex items-center justify-between py-2">
                    <Label htmlFor="screening_toggle">
                      Screening Questions
                    </Label>
                    <Switch
                      id="screening_toggle"
                      checked={showScreening}
                      onCheckedChange={(val) => {
                        setShowScreening(val);
                        if (!val) setShowScreeningRefinement(false);
                      }}
                    />
                  </div>

                  {showScreening && (
                    <div className="space-y-4 animate-in fade-in slide-in-from-top-2">
                      <div className="space-y-2">
                        <Label htmlFor="screening_questions">
                          Questions (One per line)
                        </Label>
                        <Textarea
                          id="screening_questions"
                          value={screeningQuestionsText}
                          onChange={(e) =>
                            handleScreeningQuestionsChange(e.target.value)
                          }
                          placeholder={
                            "Do you have 5 years experience?\nAre you available immediately?"
                          }
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="screening_question_prompt">
                          Answer Generation Prompt
                        </Label>
                        <Textarea
                          id="screening_question_prompt"
                          value={formData.screening_question_prompt || ""}
                          onChange={(e) =>
                            handleChange(
                              "screening_question_prompt",
                              e.target.value,
                            )
                          }
                        />
                      </div>

                      <div className="flex items-center justify-between py-2">
                        <Label htmlFor="screening_refinement_toggle">
                          Refine Answers
                        </Label>
                        <Switch
                          id="screening_refinement_toggle"
                          checked={showScreeningRefinement}
                          onCheckedChange={setShowScreeningRefinement}
                        />
                      </div>
                      {showScreeningRefinement && (
                        <div className="space-y-2">
                          <Label htmlFor="screening_question_refinement_prompt">
                            Refinement Prompt
                          </Label>
                          <Textarea
                            id="screening_question_refinement_prompt"
                            value={
                              formData.screening_question_refinement_prompt ||
                              ""
                            }
                            onChange={(e) =>
                              handleChange(
                                "screening_question_refinement_prompt",
                                e.target.value,
                              )
                            }
                          />
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>

            <div className="space-y-6">
              <Card className="h-full">
                <CardHeader>
                  <CardTitle>Output</CardTitle>
                  <CardDescription>
                    Generated content will appear here
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-6">
                  {!result && !isLoading && (
                    <div className="flex items-center justify-center h-40 text-muted-foreground border-2 border-dashed rounded-lg">
                      Run generation to see results
                    </div>
                  )}
                  {isLoading && (
                    <div className="flex items-center justify-center h-40 text-muted-foreground">
                      <Loader2 className="h-8 w-8 animate-spin" />
                    </div>
                  )}
                  {result && (
                    <div className="space-y-6">
                      {typeof result.is_valid === "boolean" && (
                        <div
                          className={`p-4 rounded-md border ${result.is_valid ? "bg-green-50 border-green-200 text-green-800" : "bg-red-50 border-red-200 text-red-800"}`}
                        >
                          <span className="font-semibold">Validation:</span>{" "}
                          {result.is_valid ? "Passed" : "Failed"}
                        </div>
                      )}

                      <div className="space-y-2">
                        <div className="flex items-center justify-between">
                          <h3 className="font-semibold">Cover Letter</h3>
                        </div>
                        <div className="bg-muted/50 rounded-md">
                          <Textarea
                            readOnly
                            className="min-h-75 font-mono border-0 bg-transparent resize-none focus-visible:ring-0"
                            value={
                              result.refined_cover_letter ||
                              result.cover_letter ||
                              "No cover letter generated."
                            }
                          />
                        </div>
                        {result.refined_cover_letter && (
                          <p className="text-xs text-muted-foreground">
                            (Displaying refined version)
                          </p>
                        )}
                      </div>

                      {(result.screening_question_answers ||
                        result.refined_screening_question_answers) && (
                        <div className="space-y-4">
                          <div className="flex items-center justify-between">
                            <h3 className="font-semibold">
                              Screening Questions
                            </h3>
                          </div>
                          {(
                            result.refined_screening_question_answers ||
                            result.screening_question_answers
                          )?.map((qa, i) => (
                            <div
                              key={i}
                              className="space-y-1 p-3 border rounded-md"
                            >
                              <p className="font-medium text-sm text-foreground">
                                {qa.question}
                              </p>
                              <p className="text-sm text-muted-foreground">
                                {qa.answer}
                              </p>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="preview" className="space-y-6 mt-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="space-y-6">
              <Card>
                <CardHeader>
                  <CardTitle>Preview Configuration</CardTitle>
                  <CardDescription>
                    Manually input data to see how the LLM receives it.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  {error && (
                    <div className="bg-destructive/15 text-destructive p-3 rounded-md text-sm border border-destructive/20">
                      {error}
                    </div>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor="preview_job_title">Job Title</Label>
                    <Textarea
                      id="preview_job_title"
                      className="min-h-15"
                      value={previewFormData.job_title}
                      onChange={(e) =>
                        handlePreviewChange("job_title", e.target.value)
                      }
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="preview_job_description">
                      Job Description
                    </Label>
                    <Textarea
                      id="preview_job_description"
                      className="min-h-37.5"
                      value={previewFormData.job_description}
                      onChange={(e) =>
                        handlePreviewChange("job_description", e.target.value)
                      }
                    />
                  </div>
                  <Separator />
                  <div className="space-y-2">
                    <Label htmlFor="preview_existing_cover_letter">
                      Existing Cover Letter
                    </Label>
                    <Textarea
                      id="preview_existing_cover_letter"
                      className="min-h-37.5"
                      placeholder="Paste existing cover letter here to test refinement preview..."
                      value={previewFormData.existing_cover_letter}
                      onChange={(e) =>
                        handlePreviewChange(
                          "existing_cover_letter",
                          e.target.value,
                        )
                      }
                    />
                  </div>
                  <Separator />
                  <div className="space-y-2">
                    <Label htmlFor="preview_screening_questions">
                      Screening Questions (One per line)
                    </Label>
                    <Textarea
                      id="preview_screening_questions"
                      className="min-h-25"
                      value={previewFormData.screening_questions_text}
                      onChange={(e) =>
                        handlePreviewChange(
                          "screening_questions_text",
                          e.target.value,
                        )
                      }
                    />
                  </div>
                </CardContent>
                <CardFooter className="flex gap-2">
                  <Button
                    onClick={handleManualPreviewCoverLetter}
                    disabled={isLoading}
                    className="flex-1"
                  >
                    Preview Cover Letter
                  </Button>
                  <Button
                    onClick={handleManualPreviewScreening}
                    disabled={isLoading}
                    className="flex-1"
                    variant="outline"
                  >
                    Preview Screening Questions
                  </Button>
                </CardFooter>
              </Card>
            </div>

            <div className="space-y-6">
              <Card className="h-full">
                <CardHeader>
                  <CardTitle>Message Preview</CardTitle>
                  <CardDescription>
                    This is the context the LLM will see.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Textarea
                    readOnly
                    className="w-full h-150 font-mono bg-muted/50"
                    value={
                      manualPreviewResult ||
                      "Run a preview to see key context..."
                    }
                  />
                </CardContent>
              </Card>
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
