# Contributing to Video Chat App

Thank you for considering contributing to Video Chat App! We welcome contributions from the community.

## Code of Conduct

By participating in this project, you are expected to uphold our code of conduct:
- Be respectful and inclusive
- Welcome newcomers and encourage diverse perspectives
- Focus on what is best for the community
- Show empathy towards other community members

## How Can I Contribute?

### Reporting Bugs

Before creating bug reports, please check the existing issues to avoid duplicates. When creating a bug report, include as many details as possible:

- **Use a clear and descriptive title**
- **Describe the exact steps to reproduce the problem**
- **Provide specific examples** to demonstrate the steps
- **Describe the behavior you observed** and what you expected to see
- **Include screenshots or animated GIFs** if applicable
- **Include your environment details**: OS, browser, Node.js version, etc.

### Suggesting Enhancements

Enhancement suggestions are tracked as GitHub issues. When creating an enhancement suggestion:

- **Use a clear and descriptive title**
- **Provide a detailed description** of the suggested enhancement
- **Explain why this enhancement would be useful**
- **List any examples** of how the enhancement would be used

### Pull Requests

1. **Fork the repository** and create your branch from `main`
2. **Install dependencies**: `npm install`
3. **Make your changes** following our coding standards
4. **Test your changes** thoroughly
5. **Run linting**: `npm run lint`
6. **Commit your changes** using clear and descriptive commit messages
7. **Push to your fork** and submit a pull request

#### Pull Request Guidelines

- Keep pull requests focused on a single feature or bug fix
- Update documentation as needed
- Follow the existing code style
- Write clear commit messages
- Reference any relevant issues in your PR description

## Development Setup

1. Clone your fork of the repository:
   ```bash
   git clone https://github.com/your-username/video-chat-app.git
   cd video-chat-app
   ```

2. Install dependencies:
   ```bash
   npm install
   ```

3. Generate TURN server certificates:
   ```bash
   make dev-generate-certs
   ```

4. Create `.env.local` with required environment variables (see README.md for details, including multiple STUN server configuration)

5. Start Docker services (Redis and TURN server):
   ```bash
   make dev-start
   ```

6. Run the development server:
   ```bash
   npm run dev
   ```

### Useful Development Commands

- `make dev-start` - Start development services
- `make dev-stop` - Stop development services
- `make dev-logs` - View service logs
- `make dev-generate-certs` - Generate certificates for TURN server

## Coding Standards

### TypeScript

- Use TypeScript for all new files
- Avoid using `any` types; prefer proper type definitions
- Use interfaces for object shapes and types for unions/primitives

### React

- Use functional components with hooks
- Follow React best practices and hooks rules
- Keep components focused and maintainable

### Code Style

- Follow the existing code style in the project
- Use meaningful variable and function names
- Add comments for complex logic
- Keep functions small and focused
- Run `npm run lint` before committing

### Commit Messages

Follow the conventional commits specification:

- `feat:` - A new feature
- `fix:` - A bug fix
- `docs:` - Documentation changes
- `style:` - Code style changes (formatting, etc.)
- `refactor:` - Code refactoring
- `test:` - Adding or updating tests
- `chore:` - Maintenance tasks

Example:
```
feat: add screen sharing functionality
fix: resolve video freezing issue on mobile
docs: update setup instructions in README
```

## Project Structure

- `src/app/` - Next.js pages and API routes
- `src/lib/` - Shared utilities and libraries
- `src/middleware.ts` - Next.js middleware
- `infra/dev/` - Development infrastructure (TURN server)
- `infra/prod/` - Production infrastructure (Docker, Nginx, Coturn)
- `public/` - Static assets

## Testing

Currently, the project does not have automated tests. Contributions to add testing infrastructure are welcome!

When testing manually:
1. Test in multiple browsers (Chrome, Firefox, Safari, Edge)
2. Test video connections between different networks
3. Test background blur functionality
4. Verify TURN server fallback works correctly

## Documentation

- Update README.md if you change functionality
- Add JSDoc comments for complex functions
- Update inline comments when changing logic

## Questions?

If you have questions about contributing, feel free to:
- Open an issue with the `question` label
- Reach out to the maintainers

## Recognition

Contributors will be recognized in the project. Thank you for making Video Chat App better!

