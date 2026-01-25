/**
 * Simple Authentication Logic using localStorage
 * NOTE: This is for demonstration/prototype purposes only.
 * In a real application, never store passwords in plain text or rely solely on client-side checks.
 */

const Auth = {
    // Keys for localStorage
    USERS_KEY: 'creditlab_users',
    CURRENT_USER_KEY: 'creditlab_current_user',

    /**
     * Check if email is available for registration
     * @param {string} email 
     * @returns {boolean} true if available
     */
    isEmailAvailable: function (email) {
        const users = this.getUsers();
        return !users.find(u => u.email === email);
    },

    /**
     * Prepare for registration (e.g., send OTP)
     * @param {string} email 
     * @returns {object} { success: boolean, message: string }
     */
    prepareRegistration: function (email) {
        if (!this.isEmailAvailable(email)) {
            return { success: false, message: 'Email already registered.' };
        }
        // In a real app, this would trigger an email/SMS OTP send
        this.sendOTP(email); // Mocks sending OTP
        return { success: true, message: 'OTP sent to email.' };
    },

    /**
     * Finalize Registration (after OTP)
     * @param {string} name 
     * @param {string} email 
     * @param {string} password 
     * @returns {object} { success: boolean, message: string }
     */
    finalizeRegister: function (name, email, password) {
        const users = this.getUsers();

        // Re-check email availability to prevent race conditions or direct access
        if (users.find(u => u.email === email)) {
            return { success: false, message: 'Email already registered.' };
        }

        const newUser = {
            id: Date.now().toString(),
            name,
            email,
            password // Storing in plain text for prototype; VERY INSECURE
        };

        users.push(newUser);
        localStorage.setItem(this.USERS_KEY, JSON.stringify(users));

        return { success: true, message: 'Registration successful!' };
    },

    /**
     * Register a new user (Legacy - kept for reference, but replaced by 2-step flow)
     * @param {string} name 
     * @param {string} email 
     * @param {string} password 
     * @returns {object} { success: boolean, message: string }
     */
    register: function (name, email, password) {
        // This is now split into prepareRegistration + finalizeRegister
        const users = this.getUsers();

        if (users.find(u => u.email === email)) {
            return { success: false, message: 'Email already registered.' };
        }

        const newUser = {
            id: Date.now().toString(),
            name,
            email,
            password // Storing in plain text for prototype; VERY INSECURE
        };

        users.push(newUser);
        localStorage.setItem(this.USERS_KEY, JSON.stringify(users));

        return { success: true, message: 'Registration successful!' };
    },

    /**
     * Validate User Credentials (Step 1 of Login)
     * @param {string} email 
     * @param {string} password 
     * @returns {object} { success: boolean, message: string, user: object }
     */
    validateCredentials: function (email, password) {
        const users = this.getUsers();
        const user = users.find(u => u.email === email && u.password === password);

        if (user) {
            return { success: true, message: 'Credentials valid.', user: user };
        }

        return { success: false, message: 'Invalid email or password.' };
    },

    /**
     * Create Session (Step 2 of Login - after OTP)
     * @param {object} user 
     */
    createSession: function (user) {
        const sessionUser = {
            id: user.id,
            name: user.name,
            email: user.email
        };
        localStorage.setItem(this.CURRENT_USER_KEY, JSON.stringify(sessionUser));
    },

    /**
     * Login a user (Legacy - kept for reference, but replaced by 2-step flow)
     * @param {string} email 
     * @param {string} password 
     * @returns {object} { success: boolean, message: string }
     */
    login: function (email, password) {
        // This is now split into validateCredentials + createSession
        const result = this.validateCredentials(email, password);
        if (result.success) {
            this.createSession(result.user);
            return { success: true, message: 'Login successful!' };
        }
        return result;
    },

    /**
     * Logout the current user
     */
    logout: function () {
        localStorage.removeItem(this.CURRENT_USER_KEY);
        window.location.href = 'login.html';
    },

    /**
     * Check if user is logged in
     * @returns {object|null} The user object if logged in, null otherwise
     */
    getCurrentUser: function () {
        const userStr = localStorage.getItem(this.CURRENT_USER_KEY);
        if (!userStr) return null;
        try {
            return JSON.parse(userStr);
        } catch (e) {
            return null;
        }
    },

    /**
     * Get all registered users
     * @returns {Array} List of users
     */
    getUsers: function () {
        const usersStr = localStorage.getItem(this.USERS_KEY);
        if (!usersStr) return [];
        try {
            return JSON.parse(usersStr);
        } catch (e) {
            return [];
        }
    },

    /**
     * Protect a page - redirect if not logged in
     */
    checkAuth: function () {
        if (!this.getCurrentUser()) {
            window.location.href = 'login.html';
        }
    },

    // OTP Related Functions

    /**
     * Generate a random 6-digit OTP
     */
    generateOTP: function () {
        return Math.floor(100000 + Math.random() * 900000).toString();
    },

    /**
     * Send OTP to the user's email
     * @param {string} email 
     * @returns {string} The generated OTP
     */
    sendOTP: function (email) {
        const otp = this.generateOTP();
        // MOCK EMAIL SERVICE logic
        console.log(`Sending OTP ${otp} to ${email}`);
        alert(`Authentication Code for ${email}: ${otp}`);

        // Store OTP with expiration (5 minutes)
        const otpData = {
            code: otp,
            expiresAt: Date.now() + 5 * 60 * 1000
        };
        localStorage.setItem(`otp_${email}`, JSON.stringify(otpData));

        return otp;
    },

    /**
     * Verify the provided OTP
     * @param {string} email 
     * @param {string} code 
     * @returns {boolean}
     */
    verifyOTP: function (email, code) {
        const otpDataStr = localStorage.getItem(`otp_${email}`);
        if (!otpDataStr) return false;

        const otpData = JSON.parse(otpDataStr);

        if (Date.now() > otpData.expiresAt) {
            localStorage.removeItem(`otp_${email}`);
            return false; // Expired
        }

        if (otpData.code === code) {
            localStorage.removeItem(`otp_${email}`); // Consume the OTP
            return true;
        }

        return false;
    }
};
