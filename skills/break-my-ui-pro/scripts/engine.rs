//! BreakMyUI 3.0. Dependency-free generation and candidate ranking.
//! All input is numeric. No URLs, HTML or file system access.
use std::{
    collections::HashSet,
    io::{self, Read},
};
type Point = [u32; 4];
fn next(seed: &mut u32, n: u32) -> u32 {
    *seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
    (*seed >> 8) % n
}
fn evolve(dim: Point, mut seed: u32, count: u32, mut history: Vec<(Point, u32)>) -> Vec<Point> {
    history.sort_by(|a, b| b.1.cmp(&a.1));
    let mut seen: HashSet<_> = history.iter().map(|x| x.0).collect();
    let mut batch = Vec::new();
    let elite = history.len().min(8) as u32;
    for i in 0..800 {
        if batch.len() >= count as usize {
            break;
        }
        let a = history[next(&mut seed, elite) as usize].0;
        let b = history[next(&mut seed, history.len() as u32) as usize].0;
        let mut p = a;
        for j in 0..4 {
            if next(&mut seed, 2) == 1 {
                p[j] = b[j]
            }
        }
        let j = next(&mut seed, 4) as usize;
        p[j] = next(&mut seed, dim[j]);
        if i % 4 == 0 {
            for k in 0..4 {
                p[k] = next(&mut seed, dim[k]);
            }
        }
        if seen.insert(p) {
            batch.push(p)
        }
    }
    batch
}
fn run(s: &str) -> Result<(), &'static str> {
    let mut lines = s.lines();
    let nums = |line: &str| {
        line.split_whitespace()
            .map(str::parse::<u32>)
            .collect::<Result<Vec<_>, _>>()
            .map_err(|_| "invalid integer")
    };
    let h = lines.next().ok_or("empty request")?;
    if h == "rank" {
        let mut rows = Vec::new();
        for line in lines {
            let row = nums(line)?;
            if row.len() != 5 {
                return Err("invalid rank row");
            }
            // New issues, unresolved failures, moved neighbours, displacement, index.
            rows.push(row)
        }
        rows.sort();
        for r in rows {
            println!("{}", r[4])
        }
        return Ok(());
    }
    let h = nums(h)?;
    if h.len() != 6 || h[5] > 80 || h[..4].iter().any(|&x| x == 0 || x > 128) {
        return Err("invalid dimensions");
    }
    let d: Point = h[..4].try_into().unwrap();
    let mut history = Vec::new();
    for line in lines {
        let r = nums(line)?;
        if r.len() != 5 || (0..4).any(|i| r[i] >= d[i]) {
            return Err("invalid case");
        }
        history.push((r[..4].try_into().unwrap(), r[4]));
    }
    if history.is_empty() {
        return Err("empty population");
    }
    for [a, b, c, d] in evolve(d, h[4], h[5], history) {
        println!("{a} {b} {c} {d}")
    }
    Ok(())
}
fn main() {
    let mut s = String::new();
    io::stdin().take(65536).read_to_string(&mut s).unwrap();
    if let Err(e) = run(&s) {
        eprintln!("{e}");
        std::process::exit(1)
    }
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn bounded_unique() {
        let seeds = vec![([0; 4], 0), ([1, 0, 0, 0], 25)];
        let a = evolve([2; 4], 21, 35, seeds.clone());
        assert_eq!(a.len(), 14);
        assert!(a.iter().all(|p| p.iter().all(|&x| x < 2)));
        assert_eq!(a, evolve([2; 4], 21, 35, seeds));
    }
    #[test]
    fn invalid() {
        assert!(run("2 3 4 2 7 8\n4 0 0 0 0").is_err());
    }
}
