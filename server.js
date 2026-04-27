require('dotenv').config()
console.log("Database Password Check:", process.env.DB_PASSWORD);
const express = require("express")
const bcrypt = require("bcrypt")
const pg = require("pg")
const jwt = require("jsonwebtoken")
const dotenv = require("dotenv")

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



app.get('/',(req, res)=> {
    res.render("index.ejs")

});

app.get('/Login',(req, res)=> {
    res.render("Login.ejs")
});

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
            { userId: user.id },
            process.env.SECRET_KEY,
            { expiresIn: "1h" }
        );

        res.json({ token });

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

// This tells the server: "When the browser asks for /api/books, go get them from Postgres"
app.get('/api/books', async (req, res) => {
    try {
        const result = await pool.query('SELECT * FROM books ORDER BY title ASC');
        res.json(result.rows); // Sends the books back to your "Loading catalog..." script
    } catch (err) {
        console.error("Database error:", err);
        res.status(500).json({ error: "Database connection failed" });
    }
});
function verifyToken(req,res,next){
const token = req.headers.authorization && req.headers.authorization.split(" ")[1];

if (!token) {
    return res.status(401).json({message: "Missing token"});
}

try {
const decoded = jwt.verify(token, process.env.SECRET_KEY);
    req.user = decoded;
    next();

} catch (error) {
    console.error("Token verification failed:", error.message);
    res.status(401).json({message: "Invalid token"});
}
}

app.get("/userinfo", verifyToken, (req,res) =>{
res.json({user:req.user});
})


//Base HMTL ADD LIBRARY HERE
app.get('/Base',(req, res)=> {
    res.render("Index.ejs")
});

//start server
app.listen(port, () => {
    console.log('Server is running on http://localhost:3000');
});