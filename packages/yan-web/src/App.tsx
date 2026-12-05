import React from 'react';
import {BrowserRouter} from 'react-router-dom';
import {ThemeProvider} from '@mui/material/styles';
import {SnackbarProvider} from 'notistack';
import CssBaseline from '@mui/material/CssBaseline';
import theme from './utils/theme';
import AppRoutes from "./routers";
import {AuthProvider} from "./provider/AuthProvider";
import AuthFeedback from './components/AuthFeedback';

const App: React.FC = () => {
    return (
        <AuthProvider>
        <BrowserRouter>
            <ThemeProvider theme={theme}>
                <CssBaseline />
                <SnackbarProvider
                    maxSnack={3}
                    anchorOrigin={{
                        vertical: 'top',
                        horizontal: 'right',
                    }}
                >
                    <AuthFeedback />
                    <AppRoutes />
                </SnackbarProvider>
            </ThemeProvider>
        </BrowserRouter>
        </AuthProvider>
    );
};

export default App;
