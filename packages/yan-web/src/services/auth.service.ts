import axiosInstance from '../config/axios';
import {AuthTokens, SignInResponse, SignUpData, User} from "../types/auth.type";

const TOKEN_STORAGE_KEY = {
    ACCESS_TOKEN: 'access_token',
    REFRESH_TOKEN: 'refresh_token',
    USER: 'user_data',
} as const;

export class AuthService {
    static async signUp(data: SignUpData): Promise<void> {
        const response = await axiosInstance.post('/auth/signup', data);
        return response.data;
    }

    static async signIn(email: string, password: string): Promise<SignInResponse> {
        try {
            const response = await axiosInstance.post<SignInResponse>('/auth/signin', {
                email,
                password,
            });

            const { tokens, user } = response.data;
            this.setTokens(tokens);
            this.setUser(user);

            return response.data;
        } catch (error) {
            this.clearAuth();
            throw error;
        }
    }

    static async refreshToken(): Promise<AuthTokens> {
        try {
            const refreshToken = this.getRefreshToken();

            if (!refreshToken) {
                throw new Error('No refresh token available');
            }

            const response = await axiosInstance.post<{ tokens: AuthTokens }>(
                '/auth/refresh-token',
                { refreshToken }
            );

            const { tokens } = response.data;
            this.setTokens(tokens);

            return tokens;
        } catch (error) {
            this.clearAuth();
            throw error;
        }
    }

    static async signOut(): Promise<void> {
        try {
            const refreshToken = this.getRefreshToken();
            if (refreshToken) {
                await axiosInstance.post('/auth/signout', { refreshToken });
            }
        } catch (error) {
            console.error('Error during sign out:', error);
        } finally {
            this.clearAuth();
            window.location.href = '/signin';
        }
    }

    static setTokens(tokens: AuthTokens): void {
        localStorage.setItem(TOKEN_STORAGE_KEY.ACCESS_TOKEN, tokens.accessToken);
        localStorage.setItem(TOKEN_STORAGE_KEY.REFRESH_TOKEN, tokens.refreshToken);
    }

    static setUser(user: User): void {
        localStorage.setItem(TOKEN_STORAGE_KEY.USER, JSON.stringify(user));
    }

    static getAccessToken(): string | null {
        return localStorage.getItem(TOKEN_STORAGE_KEY.ACCESS_TOKEN);
    }

    static getRefreshToken(): string | null {
        return localStorage.getItem(TOKEN_STORAGE_KEY.REFRESH_TOKEN);
    }

    static getUser(): User | null {
        const userData = localStorage.getItem(TOKEN_STORAGE_KEY.USER);
        return userData ? JSON.parse(userData) : null;
    }

    static clearAuth(): void {
        localStorage.removeItem(TOKEN_STORAGE_KEY.ACCESS_TOKEN);
        localStorage.removeItem(TOKEN_STORAGE_KEY.REFRESH_TOKEN);
        localStorage.removeItem(TOKEN_STORAGE_KEY.USER);
    }

    static isAuthenticated(): boolean {
        return !!this.getAccessToken() && !!this.getRefreshToken();
    }

    static hasValidSession(): boolean {
        const accessToken = this.getAccessToken();
        if (!accessToken) return false;

        try {
            // Basic JWT expiration check (you might want to use a proper JWT decoder)
            const payload = JSON.parse(atob(accessToken.split('.')[1]));
            const expirationTime = payload.exp * 1000; // Convert to milliseconds
            return Date.now() < expirationTime;
        } catch {
            return false;
        }
    }
}
