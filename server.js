const express = require("express")
const bcrypt = require("bcrypt")
const pg = require("pg")
const jwt = require("jsonwebtoken")
const dotenv = require("dotenv")
const validator = require("validator");

require("dotenv").config();

const app = express()
const port = process.env.PORT || 3000;


const pool = new pg.Pool({
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    host: process.env.DB_HOST,
    port: process.env.DB_PORT,
    database: process.env.DB_NAME

});

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static("public"));

const cookieParser = require("cookie-parser");
app.use(cookieParser());


app.get('/',(req, res)=> {
    res.render("index.ejs")

});

app.get('/Library',verifyToken,authorizeRoles("user"),(req, res)=> {
    res.render("LibraryUser.ejs")

});

app.get('/Librarian', verifyToken, authorizeRoles("librarian"), (req, res) => {
    res.render("LibraryLibrarian.ejs", {
        username: req.user.username
    });
});

//This will reference the Login page
app.get('/Login',(req, res)=> {
    res.render("Login.ejs")
});

//This will post data sent from them to you- > they send their user name and password from the client to the server
 app.post("/Login", async (req, res) => {
    try {
        const { email, password } = req.body;

        const result = await pool.query(
            "SELECT * FROM users WHERE email = $1",
            [email]
        );

        const user = result.rows[0];

        if (!user) {
            return res.status(400).json({ message: "Invalid Credentials" });
        }

        const isPasswordMatch = await bcrypt.compare(password, user.password);

        if (!isPasswordMatch) {
            return res.status(400).json({ message: "Invalid Credentials" });
        }

        const token = jwt.sign(
            {
                userId: user.id,
                username: user.username,
                email: user.email,
                role: user.role
            },
            process.env.SECRET_KEY,
            { expiresIn: "2h" }
        );

        res.cookie("token", token, {
         httpOnly: true,
         sameSite: "lax",   // CHANGE THIS
         secure: false,     // ONLY if not HTTPS
        maxAge: 12 * 60 * 60 * 1000
});

        res.json({
            role: user.role
        });

    } catch (error) {
        console.error(error.message);
        res.status(500).send("Server Error");
    }
});



app.get('/Register',(req, res)=> {
    res.render("Register.ejs")
});

app.post("/Register", async (req, res) => {
    try {
        const { username, email, password } = req.body;

        const hashedPassword = await bcrypt.hash(password, 10);

        const result = await pool.query(
            "INSERT INTO users (username, email, password) VALUES ($1, $2, $3) RETURNING *",
            [username, email, hashedPassword]
        );

        res.status(201).json({
            message: "User created",
            user: result.rows[0]
        });

    } catch (error) {
        console.error(error.message);

        // duplicate email error
        if (error.code === "23505") {
            return res.status(400).json({
                message: "Email already exists"
            });
        }

        res.status(500).send("Server Error");
    }
});
function verifyToken(req, res, next) {
    const authHeader = req.headers.authorization;
    const headerToken = authHeader && authHeader.split(" ")[1];

    const cookieToken = req.cookies && req.cookies.token;

    const token = headerToken || cookieToken;

    if (!token) {
        return res.status(401).json({ message: "Missing token" });
    }

    try {
        const decoded = jwt.verify(token, process.env.SECRET_KEY);
        req.user = decoded;
        next();
    } catch (error) {
        console.error("Token verification failed:", error.message);
        res.status(401).json({ message: "Invalid token" });
    }
}
function authorizeRoles(...allowedRoles) {
    return (req, res, next) => {
        if (!allowedRoles.includes(req.user.role)) {
            return res.status(403).json({
                message: "Access denied"
              
            });
        }

        next();
    };
}

app.get("/userinfo", verifyToken,authorizeRoles("admin"), (req,res) =>{
    res.json({user:req.user});
});

app.get('/logout', (req, res) => {
    res.clearCookie('token');
    res.redirect('/Login');
});

app.get("/api/books", verifyToken, async (req, res) => {
    try {
        const result = await pool.query(
            "SELECT * FROM books ORDER BY id DESC"
        );

        res.json(result.rows);

    } catch (error) {
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
    }
});

app.post("/api/books", verifyToken, authorizeRoles("librarian"), async (req, res) => {
    try {
        // 1. Validate the input first (Checks if title/author are empty)
        const validationError = validateBookInput(req.body);
        if (validationError) {
            return res.status(400).json({ message: validationError });
        }

        // 2. Clean the input (Escapes HTML and ensures numbers are numbers)
        const cleanedBook = cleanBookInput(req.body);

        // 3. Insert into Database
        const result = await pool.query(
            `INSERT INTO books 
            (title, quantity, author, publish_date, image, about)
            VALUES ($1, $2, $3, $4, $5, $6)
            RETURNING *`,
            [
                cleanedBook.title,
                cleanedBook.quantity,
                cleanedBook.author,
                cleanedBook.publish_date,
                cleanedBook.image,
                cleanedBook.about
            ]
        );

        res.status(201).json(result.rows[0]);

    } catch (error) {
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
    }
});

app.put("/api/books/:id", verifyToken, authorizeRoles("librarian"), async (req, res) => {
    try {
        const { id } = req.params;
        const { title, quantity, author, publish_date, image, about } = req.body;
        const cleanedBook = cleanBookInput(req.body);
        
        const result = await pool.query(
            `UPDATE books
             SET title = $1,
                 quantity = $2,
                 author = $3,
                 publish_date = $4,
                 image = $5,
                 about = $6
             WHERE id = $7
             RETURNING *`,
            [
                cleanedBook.title,
                cleanedBook.quantity,
                cleanedBook.author,
                cleanedBook.publish_date,
                cleanedBook.image,
                cleanedBook.about,
                id
            ]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: "Book not found" });
        }

        res.json(result.rows[0]);

    } catch (error) {
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
    }
});

app.delete("/api/books/:id", verifyToken, authorizeRoles("librarian"), async (req, res) => {
    try {
        const { id } = req.params;

        const result = await pool.query(
            "DELETE FROM books WHERE id = $1 RETURNING *",
            [id]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ message: "Book not found" });
        }

        res.json({ message: "Book deleted" });

    } catch (error) {
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
    }
});

// Checkout a book
app.post("/api/checkout/:id", verifyToken, authorizeRoles("user"), async (req, res) => {
    const client = await pool.connect();

    try {
        await client.query("BEGIN");

        const userId = req.user.userId;
        const bookId = req.params.id;

        // 1. Get the book
        const bookResult = await client.query(
            "SELECT * FROM books WHERE id = $1",
            [bookId]
        );

        const book = bookResult.rows[0];

        if (!book) {
            await client.query("ROLLBACK");
            return res.status(404).json({ message: "Book not found" });
        }

        if (book.quantity <= 0) {
            await client.query("ROLLBACK");
            return res.status(400).json({ message: "No copies available" });
        }

        // 2. Reduce book quantity
        await client.query(
            "UPDATE books SET quantity = quantity - 1 WHERE id = $1",
            [bookId]
        );

        // 3. Check if user already borrowed this book
        const existing = await client.query(
            "SELECT * FROM borrowed_books WHERE user_id = $1 AND book_id = $2",
            [userId, bookId]
        );

        if (existing.rows.length > 0) {
            await client.query(
                "UPDATE borrowed_books SET quantity = quantity + 1 WHERE user_id = $1 AND book_id = $2",
                [userId, bookId]
            );
        } else {
            await client.query(
                "INSERT INTO borrowed_books (user_id, book_id, quantity) VALUES ($1, $2, 1)",
                [userId, bookId]
            );
        }

        await client.query("COMMIT");

        res.json({ message: "Book borrowed successfully" });

    } catch (error) {
        await client.query("ROLLBACK");
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });

    } finally {
        client.release();
    }
});

// Get user's checked out books
app.get("/api/mybooks", verifyToken, authorizeRoles("user"), async (req, res) => {
    try {
        const userId = req.user.userId;

        const result = await pool.query(`
            SELECT 
                b.id,
                b.title,
                b.author,
                bb.quantity
            FROM borrowed_books bb
            JOIN books b ON bb.book_id = b.id
            WHERE bb.user_id = $1
        `, [userId]);

        res.json(result.rows);

    } catch (error) {
        console.error(error.message);
        res.status(500).json({ message: "Server Error" });
    }
});

//start server
app.listen(port, () => {
    console.log('Server is running on http://localhost:3000');
});


function cleanBookInput(book) {
    return {
        title: validator.escape(book.title || "").trim(),
        quantity: Number(book.quantity),
        author: validator.escape(book.author || "").trim(),
        publish_date: book.publish_date || null,
        image: book.image || "",
        about: validator.escape(book.about || "").trim()
    };
}

function cleanImagePath(image) {
    if (!image) return "";

    const trimmedImage = image.trim();

    const isLocalImage = trimmedImage.startsWith("/images/");
    const isHttpsImage = trimmedImage.startsWith("https://");

    if (!isLocalImage && !isHttpsImage) {
        return "";
    }

    return trimmedImage;
}

function validateBookInput(book) {
    const quantity = Number(book.quantity);

    if (!book.title || book.title.trim() === "") {
        return "Book title is required";
    }

    if (!book.author || book.author.trim() === "") {
        return "Book author is required";
    }

    if (!Number.isInteger(quantity) || quantity < 0) {
        return "Book quantity must be a whole number greater than or equal to 0";
    }

    return null;
}