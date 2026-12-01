export const getBackendBaseUrl = (): string => {
  const url = process.env.NEXT_PUBLIC_BACKEND_URL;

  if (!url) {
    throw new Error(
      `[getBackendBaseUrl]: Missing environment variable NEXT_PUBLIC_BACKEND_URL. Check your .env file or deployment settings.`,
    );
  }

  return url;
};

export interface ApiResponse<T> {
  error: string | null;
  data: T | null;
}

const request = async <T>(
  method: string,
  path: string,
  data?: unknown,
  requiresAuth: boolean = true,
): Promise<ApiResponse<T>> => {
  const baseUrl = getBackendBaseUrl();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };

  if (requiresAuth) {
    const token =
      typeof window !== "undefined"
        ? localStorage.getItem("access_token")
        : null;

    if (!token) {
      return { error: "Not authenticated.", data: null };
    }
    headers["Authorization"] = `Bearer ${token}`;
  }

  try {
    const response = await fetch(`${baseUrl}${path}`, {
      method,
      headers,
      body: data ? JSON.stringify(data) : undefined,
    });

    if (!response.ok) {
      let errorData: unknown;
      try {
        errorData = await response.json();
      } catch {}

      if (typeof errorData === "object" && errorData !== null) {
        const error = errorData as {
          detail?: string | Array<{ msg?: string }>;
        };

        if (Array.isArray(error.detail)) {
          const combinedMsg = error.detail
            .map((item) => item.msg)
            .filter(Boolean)
            .join(", ");
          return { error: combinedMsg || "Unknown error", data: null };
        }

        if (typeof error.detail === "string") {
          return { error: error.detail, data: null };
        }
      }
      return { error: response.statusText || "Unknown error", data: null };
    }

    if (response.status === 204) {
      return { error: null, data: {} as T };
    }

    const jsonData = await response.json();
    return { error: null, data: jsonData as T };
  } catch (e) {
    if (process.env.NODE_ENV === "development") {
      console.error(e);
    }
    return { error: "Unknown failure", data: null };
  }
};

export type UserRole = "admin" | "user";

export interface UserRepresent {
  username: string;
  role: UserRole;
  source?: "credential" | "api_key";
}

export interface UserRepresentList {
  username: string;
  role: UserRole;
  api_key: string | null;
}

export interface Token {
  access_token: string;
  token_type: string;
}

export const backendAliveCheck = async (): Promise<ApiResponse<void>> => {
  return request<void>("GET", "/alive", undefined, false);
};

export const userAuthTokenGenerate = async (
  username: string,
  password: string,
): Promise<ApiResponse<Token>> => {
  return request<Token>(
    "POST",
    "/user/auth/token/generate",
    {
      username,
      password,
    },
    false,
  );
};

export const userAuthTokenRefresh = async (): Promise<ApiResponse<Token>> => {
  return request<Token>("POST", "/user/auth/token/refresh");
};

export const userInternalCreate = async (
  username: string,
  password: string,
  role: UserRole = "user",
): Promise<ApiResponse<UserRepresent>> => {
  return request<UserRepresent>("POST", "/user/internal/create", {
    username,
    password,
    role,
  });
};

export interface UserListResponse {
  offset: number;
  limit: number;
  count: number;
  data: UserRepresentList[];
}

export const userInternalList = async (
  offset: number = 0,
  limit: number = 10,
): Promise<ApiResponse<UserListResponse>> => {
  return request<UserListResponse>("POST", "/user/internal/list", {
    offset,
    limit,
  });
};

export interface UserUpdateInternal {
  password?: string | null;
  username?: string | null;
  role?: UserRole | null;
}

export const userInternalUpdate = async (
  targetUsername: string,
  data: UserUpdateInternal,
): Promise<ApiResponse<UserRepresent>> => {
  return request<UserRepresent>(
    "POST",
    `/user/internal/update/${targetUsername}`,
    data,
  );
};

export const userInternalDelete = async (
  targetUsername: string,
): Promise<ApiResponse<void>> => {
  return request<void>("POST", `/user/internal/delete/${targetUsername}`);
};

export const userSelfUpdate = async (
  password?: string | null,
  username?: string | null,
): Promise<ApiResponse<UserRepresent>> => {
  return request<UserRepresent>("POST", "/user/self/update", {
    password,
    username,
  });
};

export interface ApiKeyResponse {
  api_key?: string | null;
}

export const userSelfApiKeyGenerate = async (): Promise<
  ApiResponse<ApiKeyResponse>
> => {
  return request<ApiKeyResponse>("POST", "/user/self/api-key/generate");
};

export const userSelfApiKeyGet = async (): Promise<
  ApiResponse<ApiKeyResponse>
> => {
  return request<ApiKeyResponse>("GET", "/user/self/api-key/get");
};

export const userSelfApiKeyRevoke = async (): Promise<ApiResponse<void>> => {
  return request<void>("POST", "/user/self/api-key/revoke");
};

export type DisabledBy = "SYSTEM_ERROR" | "BY_USER" | "BY_ADMIN";

export interface SearchProfileListItem {
  id: string;
  query: string;
  telegram_receiver_id: string;
  disabled: boolean;
  disabled_by?: DisabledBy | null;
  created_by: string;
  created_at: string;
}

export interface SearchProfileListResponse {
  offset: number;
  limit: number;
  count: number;
  data: SearchProfileListItem[];
}

export interface SearchProfilePayload {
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
  generate_draft_even_if_have_attachments?: boolean;
  total_spend_usd?: number;
  hire_rate?: number;
  review?: number;
  active_hours_start?: number | null;
  active_hours_end?: number | null;
}

export const drafterProfileCreate = async (
  payload: SearchProfilePayload,
): Promise<ApiResponse<void>> => {
  return request<void>("POST", "/drafter/profile/create", payload);
};

export const drafterProfileSelfList = async (
  offset: number = 0,
  limit: number = 10,
): Promise<ApiResponse<SearchProfileListResponse>> => {
  return request<SearchProfileListResponse>(
    "POST",
    "/drafter/profile/self/list",
    {
      offset,
      limit,
    },
  );
};

export const drafterProfileInternalList = async (
  offset: number = 0,
  limit: number = 10,
): Promise<ApiResponse<SearchProfileListResponse>> => {
  return request<SearchProfileListResponse>(
    "POST",
    "/drafter/profile/internal/list",
    { offset, limit },
  );
};

export interface SearchProfileRepresent {
  id: string;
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
  active_hours_start: number | null;
  active_hours_end: number | null;
  disabled: boolean;
  disabled_by?: string | null;
  system_error_reason?: string | null;
  created_at: string;
  created_by: string;
}

export const drafterProfileGet = async (
  profileId: string,
): Promise<ApiResponse<SearchProfileRepresent>> => {
  return request<SearchProfileRepresent>(
    "GET",
    `/drafter/profile/get/${profileId}`,
  );
};

export const drafterProfileUpdate = async (
  profileId: string,
  payload: SearchProfilePayload,
): Promise<ApiResponse<void>> => {
  return request<void>("POST", `/drafter/profile/update/${profileId}`, payload);
};

export const drafterProfileDelete = async (
  profileId: string,
): Promise<ApiResponse<void>> => {
  return request<void>("POST", `/drafter/profile/delete/${profileId}`);
};

export const drafterProfileDisable = async (
  profileId: string,
): Promise<ApiResponse<void>> => {
  return request<void>("POST", `/drafter/profile/disable/${profileId}`);
};

export const drafterProfileEnable = async (
  profileId: string,
): Promise<ApiResponse<void>> => {
  return request<void>("POST", `/drafter/profile/enable/${profileId}`);
};

export const drafterProfileDeleteCheckedJobCache = async (
  profileId: string,
): Promise<ApiResponse<void>> => {
  return request<void>(
    "POST",
    `/drafter/profile/delete-checked-job-cache/${profileId}`,
  );
};

export interface UpworkAuthUrlResponse {
  authorization_url: string;
}

export const upworkGetAuthUrl = async (): Promise<
  ApiResponse<UpworkAuthUrlResponse>
> => {
  return request<UpworkAuthUrlResponse>(
    "GET",
    "/drafter/upwork-graphql/get/auth-url",
  );
};

export const upworkCredentialSet = async (
  clientId: string,
  clientSecret: string,
  callbackUrl: string,
): Promise<ApiResponse<void>> => {
  return request<void>("POST", "/drafter/upwork-graphql/credential/set", {
    client_id: clientId,
    client_secret: clientSecret,
    callback_url: callbackUrl,
  });
};

export interface UpworkApiCredentialRepresent {
  client_id: string;
  client_secret: string;
  callback_url: string;
}

export const upworkCredentialGet = async (): Promise<
  ApiResponse<UpworkApiCredentialRepresent>
> => {
  return request<UpworkApiCredentialRepresent>(
    "GET",
    "/drafter/upwork-graphql/credential/get",
  );
};

export const upworkCredentialDelete = async (): Promise<ApiResponse<void>> => {
  return request<void>("POST", "/drafter/upwork-graphql/credential/delete");
};

export const upworkValidateAuthCode = async (
  code: string,
): Promise<ApiResponse<void>> => {
  return request<void>(
    "POST",
    "/drafter/upwork-graphql/validate/authorisation-code",
    { code },
  );
};

export interface UpworkAuthStatusResponse {
  is_authenticated: boolean;
}

export const upworkGetAuthStatus = async (): Promise<
  ApiResponse<UpworkAuthStatusResponse>
> => {
  return request<UpworkAuthStatusResponse>(
    "GET",
    "/drafter/upwork-graphql/get/auth-status",
  );
};

export interface AuthenticatedUserProfile {
  profile_url: string;
}

export const upworkGetAuthenticatedUser = async (): Promise<
  ApiResponse<AuthenticatedUserProfile>
> => {
  return request<AuthenticatedUserProfile>(
    "GET",
    "/drafter/upwork-graphql/get/authenticated-user",
  );
};

export interface Job {
  id: string;
  url: string;
  title?: string | null;
  description?: string | null;
  questions: string[];
  skills: string[];
  attachments: boolean;
  total_spend_usd: number;
  hire_rate: number;
  review: number;
}

export interface JobQueryResponse {
  jobs: Job[];
}

export const upworkQueryJobsByRecency = async (
  query: string,
): Promise<ApiResponse<JobQueryResponse>> => {
  return request<JobQueryResponse>(
    "POST",
    "/drafter/upwork-graphql/query/by-recency",
    { query },
  );
};

export interface ScannerSettings {
  batch_size: number;
  cooldown_seconds: number;
  staleness_threshold_seconds: number;
}

export interface ScannerMetrics {
  settings: ScannerSettings;
  active_profile_count: number;
  system_limit_api_calls_per_day: number;
  profile_refresh_interval_seconds: number;
}

export interface DailyUsage {
  high: number;
  low: number;
}

export interface JobSearchPrioritySettings {
  delay_seconds: number;
  request_per_day: number;
}

export interface JobSearchSettings {
  high_priority: JobSearchPrioritySettings;
  low_priority: JobSearchPrioritySettings;
}

export interface UpworkJobSearchMetrics {
  settings: JobSearchSettings;
  high_priority_usage_today: number;
  low_priority_usage_today: number;
  last_seven_days_usage: Record<string, DailyUsage>;
}

export interface ProfileMetrics {
  max_active_profiles_per_user: number;
  max_total_profiles_per_user: number;
  max_job_queries_per_day_per_user: number;
}

export interface DrafterMetrics {
  scanner: ScannerMetrics;
  job_search: UpworkJobSearchMetrics;
  profiles: ProfileMetrics;
}

export const getMetrics = async (): Promise<ApiResponse<DrafterMetrics>> => {
  return request<DrafterMetrics>("GET", "/drafter/metrics");
};

export interface ScreeningAnswer {
  question: string;
  answer: string;
}

export interface PlaygroundResponse {
  is_valid?: boolean | null;
  cover_letter: string;
  screening_question_answers?: ScreeningAnswer[] | null;
  refined_cover_letter?: string | null;
  refined_screening_question_answers?: ScreeningAnswer[] | null;
}

export interface PlaygroundRequest {
  model: string;
  model_api_key: string;
  job_title: string;
  job_description: string;
  screening_questions?: string[];
  validation_prompt?: string | null;
  cover_letter_prompt: string;
  cover_letter_refinement_prompt?: string | null;
  screening_question_prompt?: string | null;
  screening_question_refinement_prompt?: string | null;
}

export const playgroundGenerate = async (
  payload: PlaygroundRequest,
): Promise<ApiResponse<PlaygroundResponse>> => {
  return request<PlaygroundResponse>("POST", "/playground/generate", payload);
};

export interface LogTokenResponse {
  token: string;
}

export const getLogToken = async (): Promise<ApiResponse<LogTokenResponse>> => {
  return request<LogTokenResponse>("GET", "/logs/get/token");
};

export interface MessagePreviewResponse {
  message_type: string;
  message: string;
}

export const previewCoverLetter = async (
  jobTitle: string,
  jobDescription: string,
  existingCoverLetter?: string | null,
): Promise<ApiResponse<MessagePreviewResponse>> => {
  return request<MessagePreviewResponse>(
    "POST",
    "/playground/preview/cover-letter",
    {
      job_title: jobTitle,
      job_description: jobDescription,
      existing_cover_letter: existingCoverLetter,
    },
  );
};

export const previewScreeningQuestion = async (
  jobTitle: string,
  jobDescription: string,
  screeningQuestions?: string[],
  existingScreeningAnswers?: ScreeningAnswer[] | null,
): Promise<ApiResponse<MessagePreviewResponse>> => {
  return request<MessagePreviewResponse>(
    "POST",
    "/playground/preview/screening-question",
    {
      job_title: jobTitle,
      job_description: jobDescription,
      screening_questions: screeningQuestions,
      existing_screening_answers: existingScreeningAnswers,
    },
  );
};
