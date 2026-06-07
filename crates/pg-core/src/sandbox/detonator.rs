//! The Detonation Chamber.
//!
//! Statically emulates or "detonates" delayed execution paths (like `setTimeout`) by extracting
//! their closures and immediately evaluating their inner statements and variable declarations.

use swc_common::{sync::Lrc, FileName, SourceMap};
use swc_ecma_ast::{Callee, Decl, Expr, Pat, Stmt};
use swc_ecma_parser::{lexer::Lexer, Parser, StringInput, Syntax};

/// Detonation engine that extracts and immediately walks variables inside delayed closures.
pub struct Detonator;

impl Detonator {
    /// Parses a JavaScript source, finds all `setTimeout` calls, extracts their inner closures,
    /// and returns the names of all variables declared inside those closures.
    pub fn detonate_and_extract_variables(code: &str) -> Result<Vec<String>, String> {
        let cm: Lrc<SourceMap> = Default::default();
        let fm = cm.new_source_file(
            Lrc::new(FileName::Custom("detonate.js".to_string())),
            code.to_string(),
        );

        let lexer = Lexer::new(
            Syntax::default(),
            Default::default(),
            StringInput::from(&*fm),
            None,
        );

        let mut parser = Parser::new_from(lexer);
        let script = parser.parse_script().map_err(|e| format!("{:?}", e))?;

        let mut declared_vars = Vec::new();

        // Walk the AST
        for stmt in &script.body {
            Self::find_and_detonate_stmt(stmt, &mut declared_vars);
        }

        Ok(declared_vars)
    }

    fn find_and_detonate_stmt(stmt: &Stmt, vars: &mut Vec<String>) {
        match stmt {
            Stmt::Expr(expr_stmt) => Self::find_and_detonate_expr(&expr_stmt.expr, vars),
            Stmt::Block(block_stmt) => {
                for s in &block_stmt.stmts {
                    Self::find_and_detonate_stmt(s, vars);
                }
            }
            Stmt::If(if_stmt) => {
                Self::find_and_detonate_expr(&if_stmt.test, vars);
                Self::find_and_detonate_stmt(&if_stmt.cons, vars);
                if let Some(alt) = &if_stmt.alt {
                    Self::find_and_detonate_stmt(alt, vars);
                }
            }
            _ => {}
        }
    }

    fn find_and_detonate_expr(expr: &Expr, vars: &mut Vec<String>) {
        match expr {
            Expr::Call(call_expr) => {
                if let Callee::Expr(callee_expr) = &call_expr.callee {
                    if let Expr::Ident(ident) = &**callee_expr {
                        if ident.sym.as_ref() == "setTimeout" {
                            // Detonate: extract the first argument (closure function)
                            if let Some(first_arg) = call_expr.args.first() {
                                Self::evaluate_closure(&first_arg.expr, vars);
                            }
                        }
                    }
                }

                // Walk other arguments
                for arg in &call_expr.args {
                    Self::find_and_detonate_expr(&arg.expr, vars);
                }
            }
            Expr::Paren(paren_expr) => Self::find_and_detonate_expr(&paren_expr.expr, vars),
            Expr::Bin(bin_expr) => {
                Self::find_and_detonate_expr(&bin_expr.left, vars);
                Self::find_and_detonate_expr(&bin_expr.right, vars);
            }
            _ => {}
        }
    }

    fn evaluate_closure(expr: &Expr, vars: &mut Vec<String>) {
        match expr {
            Expr::Fn(fn_expr) => {
                if let Some(body) = &fn_expr.function.body {
                    for stmt in &body.stmts {
                        Self::extract_vars_from_stmt(stmt, vars);
                    }
                }
            }
            Expr::Arrow(arrow_expr) => {
                match &*arrow_expr.body {
                    swc_ecma_ast::BlockStmtOrExpr::BlockStmt(block) => {
                        for stmt in &block.stmts {
                            Self::extract_vars_from_stmt(stmt, vars);
                        }
                    }
                    swc_ecma_ast::BlockStmtOrExpr::Expr(e) => {
                        // Arrow function with implicit return expression
                        // (e.g. () => x = 10)
                        Self::find_and_detonate_expr(e, vars);
                    }
                }
            }
            _ => {}
        }
    }

    fn extract_vars_from_stmt(stmt: &Stmt, vars: &mut Vec<String>) {
        match stmt {
            Stmt::Decl(Decl::Var(var_decl)) => {
                for decl in &var_decl.decls {
                    Self::extract_vars_from_pat(&decl.name, vars);
                    if let Some(init) = &decl.init {
                        Self::find_and_detonate_expr(init, vars);
                    }
                }
            }
            Stmt::Expr(expr_stmt) => Self::find_and_detonate_expr(&expr_stmt.expr, vars),
            Stmt::Block(block_stmt) => {
                for s in &block_stmt.stmts {
                    Self::extract_vars_from_stmt(s, vars);
                }
            }
            Stmt::If(if_stmt) => {
                Self::extract_vars_from_stmt(&if_stmt.cons, vars);
                if let Some(alt) = &if_stmt.alt {
                    Self::extract_vars_from_stmt(alt, vars);
                }
            }
            _ => {}
        }
    }

    fn extract_vars_from_pat(pat: &Pat, vars: &mut Vec<String>) {
        match pat {
            Pat::Ident(binding_ident) => {
                vars.push(binding_ident.id.sym.to_string());
            }
            _ => {}
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_detonate_set_timeout_function() {
        let code = "setTimeout(function() { let secretKey = 42; var apiToken = 'xyz'; }, 1000);";
        let vars = Detonator::detonate_and_extract_variables(code).unwrap();
        assert_eq!(vars, vec!["secretKey".to_string(), "apiToken".to_string()]);
    }

    #[test]
    fn test_detonate_set_timeout_arrow() {
        let code = "setTimeout(() => { const targetUrl = 'http://evil.com'; }, 500);";
        let vars = Detonator::detonate_and_extract_variables(code).unwrap();
        assert_eq!(vars, vec!["targetUrl".to_string()]);
    }
}
