/**
 * Messages shown to users by the auth flows. Kept free of server imports so
 * the login/register pages can compare against them.
 */

/** Every login failure: never reveals whether an email exists. */
export const INVALID_CREDENTIALS = 'Email ou senha inválidos'

/** Login blocked by the rate limiter. */
export const TOO_MANY_ATTEMPTS =
  'Muitas tentativas. Aguarde alguns minutos e tente novamente.'

/**
 * Sign-up refused for a reason the user must not learn from the response
 * (e.g. the email already has an account). The real reason goes to logs.
 */
export const REGISTER_FAILED =
  'Não foi possível concluir o cadastro. Se você já tem uma conta, entre ou recupere sua senha.'

/** Sign-up blocked by the rate limiter. */
export const TOO_MANY_REGISTRATIONS =
  'Muitas tentativas de cadastro. Aguarde um pouco e tente novamente.'

/** Password reset requests blocked by the rate limiter. */
export const TOO_MANY_RESET_REQUESTS =
  'Muitas solicitações de recuperação. Aguarde um pouco e tente novamente.'

/** Password reset or reset-link checks blocked by the rate limiter. */
export const TOO_MANY_RESET_ATTEMPTS =
  'Muitas tentativas de redefinir a senha. Aguarde um pouco e tente novamente.'

/** Same answer whether or not the email has an account. */
export const RESET_REQUEST_ACCEPTED =
  'Se o email existir, você receberá instruções para resetar sua senha.'
