import React from 'react';
import {Box, Container} from '@mui/material';
import {Navigate, Outlet} from 'react-router-dom';
import {authLayoutStyles} from "./style";
import { useAuthContext } from '../../hooks/useAuth';
import SessionCheck from '../../components/SessionCheck';

const AuthLayout: React.FC = () => {

    const { status } = useAuthContext();
    if (status === 'checking' || status === 'unavailable') return <SessionCheck />;
    if (status === 'signed-in') return <Navigate to="/" replace />;

    return (
        <Container component="main" maxWidth="sm">
            <Box sx={authLayoutStyles.root}>
                <Outlet />
            </Box>
        </Container>
    );
};

export default AuthLayout;
