/** The parent's sign-in: mobile number, a 6 digit code on WhatsApp, and the school when the number has more than one. */
import { Platform } from 'react-native';
import { api, authedApi, unwrap } from '@/core/network/apiClient';
import { ApiEndpoints } from '@/core/network/endpoints';
import type { Me, Session } from '@/core/session/types';

export interface CodeSent {
  expiresInSeconds: number;
  resendAfterSeconds: number;
  /** Only from a test server with no WhatsApp set up: nothing was sent. */
  devOtp?: string;
}

export interface SchoolChoice {
  tenantId: string;
  name: string;
  branch: string | null;
  medium: string | null;
  address: string;
  children: string[];
}

/** A school the signed-in parent's number opens; `current` is the one open now. */
export type MySchool = SchoolChoice & { current: boolean };

export type Verified =
  | ({ chooseSchool: false } & Session)
  | { chooseSchool: true; selectionToken: string; schools: SchoolChoice[] };

const device = () => (Platform.OS === 'ios' ? 'ios' : 'android');

export const authApi = {
  async sendOtp(mobile: string): Promise<CodeSent> {
    const res = await api.post(ApiEndpoints.sendOtp, { mobile });
    return unwrap<CodeSent>(res.data);
  },
  async resendOtp(mobile: string): Promise<CodeSent> {
    const res = await api.post(ApiEndpoints.resendOtp, { mobile });
    return unwrap<CodeSent>(res.data);
  },
  async verifyOtp(mobile: string, otp: string): Promise<Verified> {
    const res = await api.post(ApiEndpoints.verifyOtp, {
      mobile,
      otp,
      device: device(),
    });
    return unwrap<Verified>(res.data);
  },
  async selectSchool(
    selectionToken: string,
    tenantId: string,
  ): Promise<Session> {
    const res = await api.post(ApiEndpoints.selectSchool, {
      selectionToken,
      tenantId,
      device: device(),
    });
    return unwrap<Session>(res.data);
  },
  async schools(): Promise<MySchool[]> {
    const res = await authedApi.get(ApiEndpoints.schools);
    return unwrap<MySchool[]>(res.data);
  },
  async switchSchool(tenantId: string): Promise<Session> {
    const res = await authedApi.post(ApiEndpoints.switchSchool, {
      tenantId,
      device: device(),
    });
    return unwrap<Session>(res.data);
  },
  async me(): Promise<Me> {
    const res = await authedApi.get(ApiEndpoints.me);
    return unwrap<Me>(res.data);
  },
  async logout(refreshToken: string): Promise<void> {
    await api.post(ApiEndpoints.logout, { refreshToken });
  },
};
