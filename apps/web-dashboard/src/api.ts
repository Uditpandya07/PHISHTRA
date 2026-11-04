export const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = localStorage.getItem('token');
  const headers = new Headers(options.headers);
  
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (!headers.has('Content-Type') && !(options.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    let errorMsg = 'An error occurred';
    try {
      const errData = await response.json();
      errorMsg = errData.detail || errorMsg;
    } catch {
      // JSON parse failed, use default message
    }
    throw new Error(errorMsg);
  }

  return response.json() as Promise<T>;
}

export const api = {
  // Admin Auth
  login: async (username: string, password: string) => {
    return request<{ access_token: string; role: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
  },

  // License Management
  listLicenses: async (status?: string) => {
    const query = status && status !== 'all' ? `?status=${status}` : '';
    return request<any[]>(`/api/v1/licenses${query}`);
  },

  listTrials: async (skip: number = 0, limit: number = 100) => {
    return request<any[]>(`/api/v1/trials?skip=${skip}&limit=${limit}`);
  },

  generateLicense: async (data: { product_tier: string; notes?: string }) => {
    return request<{ license_key: string; product_tier: string; status: string }>('/api/v1/licenses/generate', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  revokeLicense: async (licenseKey: string, reason?: string) => {
    return request<{ success: boolean; message: string }>('/api/v1/licenses/revoke', {
      method: 'POST',
      body: JSON.stringify({ license_key: licenseKey, reason }),
    });
  },

  unbindDevice: async (licenseKey: string, reason: string) => {
    return request<{ success: boolean; message: string }>('/api/v1/licenses/unbind', {
      method: 'POST',
      body: JSON.stringify({ license_key: licenseKey, reason }),
    });
  },

  // Analytics
  getAnalytics: async () => {
    return await request<{
      total_activations: number;
      active_licenses: number;
      expired_licenses: number;
      revoked_licenses: number;
      regenerated_licenses: number;
      total_regenerations: number;
      expiry_distribution: Record<string, number>;
      tier_distribution: Record<string, number>;
    }>('/api/v1/admin/analytics');
  },

  getDashboardTelemetry: async () => {
    return await request<{
      feed: Array<any>;
      performance: Array<any>;
      volume: Array<any>;
    }>('/api/v1/admin/telemetry/dashboard');
  },

  // Diagnostics
  runDiagnostics: async () => {
    return request<{
      status: string;
      checks: Array<{ id: string; name: string; category: string; status: string; latency?: number; details?: string; remediation?: { label: string; actionId: string } }>;
    }>('/api/v1/admin/diagnostics/run');
  },

  fixDiagnostic: async (actionId: string) => {
    return request<{ success: boolean; logs: string[] }>('/api/v1/admin/diagnostics/fix', {
      method: 'POST',
      body: JSON.stringify({ actionId }),
    });
  },

  // Users & Auth Security
  getCaptcha: async () => {
    return request<{ challenge_id: string; svg: string; expires_in_seconds: number }>('/api/v1/users/captcha');
  },
  sendOtp: async (data: {
    email: string;
    purpose: 'register' | 'reset_password' | 'delete_account';
    captcha_id: string;
    captcha_answer: string;
  }) => {
    return request<{ status: string; message: string; expires_in_seconds: number; dev_otp_preview?: string }>(
      '/api/v1/users/otp/send',
      { method: 'POST', body: JSON.stringify(data) }
    );
  },
  verifyOtp: async (data: {
    email: string;
    purpose: 'register' | 'reset_password' | 'delete_account';
    otp_code: string;
  }) => {
    return request<{ status: string; valid: boolean }>('/api/v1/users/otp/verify', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  userRegister: async (data: {
    full_name: string;
    email: string;
    phone?: string;
    organization?: string;
    country?: string;
    password: string;
    confirm_password: string;
    security_question?: string;
    security_answer?: string;
    accepted_terms: boolean;
    otp_code: string;
    captcha_id: string;
    captcha_answer: string;
  }) => {
    return request<{
      status: string;
      message: string;
      access_token: string;
      token_type: string;
      username: string;
      email: string;
      full_name: string;
    }>('/api/v1/users/register', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  userLogin: async (data: {
    username: string;
    password: string;
    captcha_id?: string;
    captcha_answer?: string;
  }) => {
    return request<{
      access_token: string;
      token_type: string;
      username: string;
      email?: string;
      full_name?: string;
    }>('/api/v1/users/login', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  forgotPasswordReset: async (data: {
    email: string;
    otp_code: string;
    new_password: string;
    confirm_password: string;
  }) => {
    return request<{ status: string; message: string }>('/api/v1/users/forgot-password/reset', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  changePassword: async (data: {
    current_password: string;
    new_password: string;
    confirm_password: string;
  }) => {
    return request<{ status: string; message: string }>('/api/v1/users/change-password', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  deleteAccount: async (data: {
    password: string;
    otp_code: string;
    confirmation_text: string;
  }) => {
    return request<{ status: string; message: string }>('/api/v1/users/account', {
      method: 'DELETE',
      body: JSON.stringify(data),
    });
  },
  getUserProfile: async (username: string) => {
    return request<{
      username: string;
      email: string;
      full_name: string;
      phone: string;
      organization: string;
      country: string;
      is_verified: boolean;
      created_at: string;
    }>(`/api/v1/users/${encodeURIComponent(username)}/profile`);
  },
  updateUserProfile: async (
    username: string,
    data: { full_name?: string; phone?: string; organization?: string; country?: string }
  ) => {
    return request<{
      status: string;
      username: string;
      email: string;
      full_name: string;
      phone: string;
      organization: string;
      country: string;
      is_verified: boolean;
      created_at: string;
    }>(`/api/v1/users/${encodeURIComponent(username)}/profile`, {
      method: 'PUT',
      body: JSON.stringify(data),
    });
  },
  getUserLicenses: async (username: string) => {
    return request<any[]>(`/api/v1/users/${encodeURIComponent(username)}/licenses`);
  },

  // Audit Logs
  getAuditLogs: async () => {
    return request<any[]>('/api/v1/admin/audit');
  },
  createAuditLog: async (data: { action: string; details?: string }) => {
    return request<{ status: string }>('/api/v1/admin/audit', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },

  // Custom Rules
  getUserRules: async (username: string) => {
    return request<any[]>(`/api/v1/users/${username}/rules`);
  },
  addUserRule: async (username: string, data: { domain: string; action: string }) => {
    return request<{ status: string }>(`/api/v1/users/${username}/rules`, {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  deleteUserRule: async (username: string, ruleId: number) => {
    return request<{ status: string }>(`/api/v1/users/${username}/rules/${ruleId}`, {
      method: 'DELETE',
    });
  },

  // Developer 7-Day Free Trial (IP-guarded)
  claimDeveloperTrial: async (accepted_terms: boolean) => {
    return request<{
      success: boolean;
      license_key: string;
      product_tier: string;
      days_remaining: number;
      expires_at: string;
      ip_logged: string;
      message: string;
    }>('/api/v1/licenses/developer-trial', {
      method: 'POST',
      body: JSON.stringify({ accepted_terms }),
    });
  },

  // Support & Complaints
  submitSupportTicket: async (data: {
    name: string;
    email: string;
    category: string;
    subject: string;
    license_key?: string;
    message: string;
  }) => {
    return request<{
      success: boolean;
      ticket_id: number;
      status: string;
      message: string;
    }>('/api/v1/support/tickets', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  },
  listSupportTickets: async () => {
    return request<any[]>('/api/v1/support/tickets');
  },
  replySupportTicket: async (ticketId: number, reply_message: string) => {
    return request<{
      success: boolean;
      email_sent: boolean;
      mailto_url: string;
      ticket: any;
    }>(`/api/v1/support/tickets/${ticketId}/reply`, {
      method: 'POST',
      body: JSON.stringify({ reply_message }),
    });
  },
};
