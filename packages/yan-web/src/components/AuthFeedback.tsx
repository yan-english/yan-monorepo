import { useEffect } from 'react';
import { useSnackbar } from 'notistack';
import { useAuthContext } from '../hooks/useAuth';

export default function AuthFeedback() {
    const { notice, clearNotice } = useAuthContext();
    const { enqueueSnackbar } = useSnackbar();
    useEffect(() => {
        if (notice) {
            enqueueSnackbar(notice, { variant: 'warning', preventDuplicate: true });
            clearNotice();
        }
    }, [notice, clearNotice, enqueueSnackbar]);
    return null;
}
