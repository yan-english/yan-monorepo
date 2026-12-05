export interface SignUpData {
    firstName: string;
    lastName: string;
    email: string;
    password: string;
}

export interface AuthTokens {
    accessToken: string;
    refreshToken: string;
}

export interface User {
    id: string;
    email: string;
    firstName: string | null;
    lastName: string | null;
}

export interface SignInResponse extends AuthTokens {
    user: User;
}
