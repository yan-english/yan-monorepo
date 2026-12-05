import axios from 'axios';
import axiosInstance, { authTransport } from '../config/axios';
import type { AuthTokens, SignInResponse, SignUpData, User } from '../types/auth.type';

const isString = (value: unknown): value is string =>
    typeof value === 'string' && value.trim().length > 0;

function readUser(value: unknown): User {
    const user = value as Partial<User> | null;
    if (!isString(user?.id) || !isString(user.email) ||
        !(user.firstName === null || isString(user.firstName)) ||
        !(user.lastName === null || isString(user.lastName))) {
        throw new Error('Invalid session response');
    }
    return { id: user.id, email: user.email, firstName: user.firstName, lastName: user.lastName };
}

export function readTokens(value: unknown): AuthTokens {
    const tokens = value as Partial<AuthTokens> | null;
    if (!isString(tokens?.accessToken) || !isString(tokens.refreshToken)) {
        throw new Error('Invalid token response');
    }
    return { accessToken: tokens.accessToken, refreshToken: tokens.refreshToken };
}

interface Envelope<T> {
    data: T;
}

export async function signIn(email: string, password: string): Promise<SignInResponse> {
    const { data } = await authTransport.post<Envelope<SignInResponse>>('/auth/login', { email, password });
    return { ...readTokens(data?.data), user: readUser(data?.data?.user) };
}

export async function signUp({ firstName, lastName, email, password }: SignUpData) {
    const { data } = await authTransport.post<Envelope<{ value: string }>>('/users', {
        firstName,
        lastName,
        email,
        password,
        intent: 'register',
    });
    if (!isString(data?.data?.value)) throw new Error('Invalid registration response');
    return data.data.value;
}

export async function getSession(): Promise<User> {
    const { data } = await axiosInstance.get<Envelope<User>>('/auth/session');
    return readUser(data?.data);
}

export async function refreshToken(refreshToken: string): Promise<AuthTokens> {
    const { data } = await authTransport.post<Envelope<AuthTokens>>('/auth/refresh-token', { refreshToken });
    return readTokens(data?.data);
}

export async function signOut(refreshToken: string): Promise<void> {
    const response = await authTransport.post('/auth/sign-out', { refreshToken });
    if (response.status !== 204) throw new Error('Sign-out could not be confirmed');
}

export function authFormError(error: unknown, action: 'sign-in' | 'register'): string {
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    if (action === 'sign-in') {
        if (status === 400) return 'Check your email and password and try again.';
        if (status === 401) return 'Invalid email or password.';
        return 'Unable to sign in. Please try again.';
    }
    if (status === 400) return 'Check your registration details and try again.';
    if (status === 409) return 'Unable to register with these details. Try signing in.';
    return 'Unable to register. Please try again.';
}
