import { Alert, Button, CircularProgress, Stack } from '@mui/material';
import { useAuthContext } from '../hooks/useAuth';

export default function SessionCheck() {
    const { status, restore } = useAuthContext();
    if (status === 'unavailable') {
        return (
            <Alert severity="error" action={<Button onClick={() => void restore()}>Try again</Button>}>
                Unable to verify your session. Check your connection and try again.
            </Alert>
        );
    }
    return (
        <Stack alignItems="center" padding={3}>
            <CircularProgress aria-label="Checking your session" />
        </Stack>
    );
}
