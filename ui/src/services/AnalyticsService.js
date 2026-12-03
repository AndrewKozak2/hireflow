import api, { apiClient } from "./AxiosService";

// The API reads `from`/`to` as calendar days in this time zone, so a day
// starts at the viewer's midnight rather than at UTC midnight.
const withTimeZone = (params) => ({
  ...params,
  tz: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
});

export const AnalyticsService = {
  getDashboardStats: () => apiClient.get("/analytics/dashboard-stats"),
  getSources: (params) =>
    apiClient.get("/analytics/sources", { params: withTimeZone(params) }),
  getMetrics: (params) =>
    apiClient.get("/analytics/metrics", { params: withTimeZone(params) }),
  getFunnel: (params) =>
    apiClient.get("/analytics/funnel", { params: withTimeZone(params) }),
  exportCsv: (params) =>
    api.get("/analytics/export", {
      params: withTimeZone(params),
      responseType: "blob",
    }),
  getRecruitmentCosts: (params) =>
    apiClient.get("/analytics/recruitment-costs", {
      params: withTimeZone(params),
    }),
};
